export interface StockQuoteResult {
  symbol: string;
  exchange: string;
  companyName: string;
  currency: string;
  price: number;
  previousClose: number;
  changePercent: number;
  marketCapCr: number;
  sharesOutstandingCr: number;
  source: 'twelvedata_live' | 'nse_reference_snapshot';
  asOf: string;
}

const NSE_REFERENCE_QUOTES: Record<string, Omit<StockQuoteResult, 'source' | 'asOf'>> = {
  TCS: {
    symbol: 'TCS',
    exchange: 'NSE',
    companyName: 'Tata Consultancy Services Ltd.',
    currency: 'INR',
    price: 3892.5,
    previousClose: 3854.2,
    changePercent: 0.99,
    marketCapCr: 1408340,
    sharesOutstandingCr: 361.81,
  },
  RELIANCE: {
    symbol: 'RELIANCE',
    exchange: 'NSE',
    companyName: 'Reliance Industries Ltd.',
    currency: 'INR',
    price: 1294.8,
    previousClose: 1281.4,
    changePercent: 1.05,
    marketCapCr: 1752180,
    sharesOutstandingCr: 1353.24,
  },
  HDFCBANK: {
    symbol: 'HDFCBANK',
    exchange: 'NSE',
    companyName: 'HDFC Bank Ltd.',
    currency: 'INR',
    price: 1742.6,
    previousClose: 1729.0,
    changePercent: 0.79,
    marketCapCr: 1331650,
    sharesOutstandingCr: 764.18,
  },
  INFY: {
    symbol: 'INFY',
    exchange: 'NSE',
    companyName: 'Infosys Ltd.',
    currency: 'INR',
    price: 1648.25,
    previousClose: 1635.9,
    changePercent: 0.75,
    marketCapCr: 684320,
    sharesOutstandingCr: 415.18,
  },
};

export class QuoteNotFoundError extends Error {
  readonly symbol: string;
  constructor(symbol: string) {
    super(
      `No price available for "${symbol}". Live quotes need a TWELVEDATA_API_KEY; without one, only ${Object.keys(NSE_REFERENCE_QUOTES).join(', ')} have offline reference snapshots.`
    );
    this.name = 'QuoteNotFoundError';
    this.symbol = symbol;
  }
}

export async function getLiveStockPrice(rawSymbol: string): Promise<StockQuoteResult> {
  const normalized = rawSymbol.trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
  const apiKey = process.env.TWELVEDATA_API_KEY;

  if (apiKey) {
    try {
      const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(normalized)}:NSE&apikey=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as Record<string, string>;
        if (data && data.close && !data.code) {
          const price = parseFloat(data.close);
          const previousClose = parseFloat(data.previous_close || data.close);
          const changePercent = parseFloat(data.percent_change || '0');
          const ref = NSE_REFERENCE_QUOTES[normalized];
          return {
            symbol: normalized,
            exchange: 'NSE',
            companyName: data.name || ref?.companyName || normalized,
            currency: data.currency || 'INR',
            price: Number(price.toFixed(2)),
            previousClose: Number(previousClose.toFixed(2)),
            changePercent: Number(changePercent.toFixed(2)),
            marketCapCr: ref ? Math.round(price * ref.sharesOutstandingCr) : 0,
            sharesOutstandingCr: ref?.sharesOutstandingCr ?? 0,
            source: 'twelvedata_live',
            asOf: data.datetime || new Date().toISOString().slice(0, 10),
          };
        }
      }
    } catch {
      // Fall through cleanly to NSE reference snapshot when external quote API is unreachable
    }
  }

  const snapshot = NSE_REFERENCE_QUOTES[normalized];
  if (snapshot) {
    return {
      ...snapshot,
      source: 'nse_reference_snapshot',
      asOf: '2026-11-28',
    };
  }

  throw new QuoteNotFoundError(normalized);
}

export type RatioType =
  | 'pe_ratio'
  | 'pb_ratio'
  | 'roe'
  | 'operating_margin'
  | 'net_margin'
  | 'debt_to_equity'
  | 'yoy_growth'
  | 'ebitda_margin';

export interface RatioInput {
  ratioType: RatioType;
  numerator: number;
  denominator: number;
  unitLabel?: string;
}

export interface RatioOutput {
  ratioType: RatioType;
  formula: string;
  numerator: number;
  denominator: number;
  value: number;
  formatted: string;
  interpretation: string;
}

export function calculateFinancialRatio(input: RatioInput): RatioOutput {
  const { ratioType, numerator, denominator } = input;
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) {
    throw new Error('Both numerator and denominator must be finite numbers.');
  }
  if (denominator === 0) {
    throw new Error(`Denominator cannot be zero when computing ${ratioType}.`);
  }

  switch (ratioType) {
    case 'pe_ratio': {
      const value = Number((numerator / denominator).toFixed(2));
      return {
        ratioType,
        formula: 'Share Price (INR) / Diluted EPS (INR)',
        numerator,
        denominator,
        value,
        formatted: `${value}x`,
        interpretation: `Investors pay ₹${value} per ₹1 of annual earnings.`,
      };
    }
    case 'pb_ratio': {
      const value = Number((numerator / denominator).toFixed(2));
      return {
        ratioType,
        formula: 'Share Price (INR) / Book Value Per Share (INR)',
        numerator,
        denominator,
        value,
        formatted: `${value}x`,
        interpretation: `Stock trades at ${value}x book equity value.`,
      };
    }
    case 'roe': {
      const value = Number(((numerator / denominator) * 100).toFixed(2));
      return {
        ratioType,
        formula: '(Net Profit / Average Shareholders Equity) × 100',
        numerator,
        denominator,
        value,
        formatted: `${value}%`,
        interpretation: `Generates ${value}% return on shareholder equity.`,
      };
    }
    case 'operating_margin': {
      const value = Number(((numerator / denominator) * 100).toFixed(2));
      return {
        ratioType,
        formula: '(Operating Income / Revenue) × 100',
        numerator,
        denominator,
        value,
        formatted: `${value}%`,
        interpretation: `Core operations retain ${value}% of revenue before interest and taxes.`,
      };
    }
    case 'ebitda_margin': {
      const value = Number(((numerator / denominator) * 100).toFixed(2));
      return {
        ratioType,
        formula: '(EBITDA / Revenue) × 100',
        numerator,
        denominator,
        value,
        formatted: `${value}%`,
        interpretation: `Operating cash proxy margin is ${value}% of revenue.`,
      };
    }
    case 'net_margin': {
      const value = Number(((numerator / denominator) * 100).toFixed(2));
      return {
        ratioType,
        formula: '(Profit After Tax / Revenue) × 100',
        numerator,
        denominator,
        value,
        formatted: `${value}%`,
        interpretation: `Bottom-line net profit conversion is ${value}% of revenue.`,
      };
    }
    case 'debt_to_equity': {
      const value = Number((numerator / denominator).toFixed(2));
      return {
        ratioType,
        formula: 'Total Debt / Total Shareholders Equity',
        numerator,
        denominator,
        value,
        formatted: `${value}x`,
        interpretation: `${value} rupees of debt per rupee of equity.`,
      };
    }
    case 'yoy_growth': {
      const value = Number((((numerator - denominator) / Math.abs(denominator)) * 100).toFixed(2));
      return {
        ratioType,
        formula: '((Current Period - Prior Period) / Prior Period) × 100',
        numerator,
        denominator,
        value,
        formatted: `${value >= 0 ? '+' : ''}${value}%`,
        interpretation: `Year-over-year change of ${value >= 0 ? '+' : ''}${value}%.`,
      };
    }
  }
}
