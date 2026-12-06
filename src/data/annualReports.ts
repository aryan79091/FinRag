import type { EvalTestCase, FinancialDocument } from '../rag/types';

export const SEED_DOCUMENTS: FinancialDocument[] = [
  {
    id: 'tcs-fy25',
    companyName: 'Tata Consultancy Services Ltd.',
    ticker: 'TCS',
    exchange: 'NSE',
    fiscalYear: 'FY 2024-25',
    reportTitle: 'TCS Integrated Annual Report FY25',
    sector: 'IT Services & Consulting',
    keyMetrics: {
      revenue: '₹2,55,324 Cr',
      operatingMetricLabel: 'Operating Margin',
      operatingMetricValue: '24.30%',
      eps: '₹134.19',
      roe: '52.4%',
    },
    pages: [
      {
        pageNumber: 14,
        sectionTitle: 'Financial Highlights & Revenue Performance',
        content:
          'Tata Consultancy Services (TCS) recorded consolidated revenue of ₹2,55,324 crore in FY25 compared to ₹2,40,893 crore in FY24, delivering 5.99% year-over-year growth in INR terms and 4.2% in constant currency. Profit After Tax (PAT) stood at ₹48,553 crore with a net profit margin of 19.02%. Diluted Earnings Per Share (EPS) reached ₹134.19 compared to ₹125.88 in the prior fiscal year. Total Contract Value (TCV) of order book closed at $39.4 billion for FY25, reflecting sustained enterprise demand in cloud migration, cyber security, and generative AI modernization.',
      },
      {
        pageNumber: 28,
        sectionTitle: 'Operating Margin & Cost Structure',
        content:
          'Operating income (EBIT) for FY25 was ₹62,043 crore, translating to an operating margin of 24.30%, an expansion of 30 basis points from 24.00% in FY24. Margin resilience was driven by utilization improvement reaching 83.4%, pyramid optimization, and disciplined subcontractor expense management (reduced to 5.8% of revenue). Free cash flow generated during the year was ₹46,980 crore, representing 96.8% cash conversion from net profit.',
      },
      {
        pageNumber: 46,
        sectionTitle: 'Segment & Geographic Revenue Mix',
        content:
          'Banking, Financial Services and Insurance (BFSI) remained the largest vertical at 31.2% of revenue, showing sequential recovery in North America during H2 FY25. Consumer Business contributed 15.8%, Life Sciences & Healthcare 10.7%, and Manufacturing 8.9%. Geographically, North America accounted for 49.4% of revenue, UK 17.1%, Continental Europe 14.6%, and India surged to 8.2% driven by the BSNL 4G/5G core network rollout.',
      },
      {
        pageNumber: 71,
        sectionTitle: 'Human Capital & Attrition Metrics',
        content:
          'TCS closed FY25 with a global workforce of 6,07,979 employees representing 152 nationalities, with women comprising 35.4% of the headcount. Last Twelve Months (LTM) IT Services attrition stabilized at 13.3%, well inside the management comfort band of 11% to 13.5%. Over 3,80,000 associates were trained in foundational and applied AI/GenAI competencies through the Elevate and AI.Cloud skilling programs.',
      },
      {
        pageNumber: 112,
        sectionTitle: 'Balance Sheet, Equity & Capital Allocation',
        content:
          'Total Shareholders Equity as of March 31, 2025 stood at ₹94,756 crore against ₹90,488 crore in FY24, yielding a Return on Equity (ROE) of 52.4% on average equity. Book Value Per Share (BVPS) was ₹261.89. The company maintained zero long-term debt on its balance sheet (lease liabilities excluded, Debt-to-Equity of 0.00x). Total cash, bank balances, and liquid investments stood at ₹54,820 crore. Board recommended a total dividend payout of ₹126 per share including special dividends, returning 93.9% of free cash flow to shareholders.',
      },
    ],
  },
  {
    id: 'reliance-fy25',
    companyName: 'Reliance Industries Ltd.',
    ticker: 'RELIANCE',
    exchange: 'NSE',
    fiscalYear: 'FY 2024-25',
    reportTitle: 'Reliance Industries Integrated Annual Report FY25',
    sector: 'Diversified Conglomerate (Energy, Telecom, Retail)',
    keyMetrics: {
      revenue: '₹10,71,174 Cr',
      operatingMetricLabel: 'EBITDA Margin',
      operatingMetricValue: '17.12%',
      eps: '₹52.69',
      roe: '8.7%',
    },
    pages: [
      {
        pageNumber: 18,
        sectionTitle: 'Consolidated Financial Performance',
        content:
          'Reliance Industries Limited achieved consolidated gross revenue of ₹10,71,174 crore in FY25, up 7.1% from ₹10,00,122 crore in FY24. Consolidated EBITDA rose to ₹1,83,422 crore, representing a consolidated EBITDA margin of 17.12%. Net Profit (PAT attributable to owners) reached ₹71,304 crore, while Diluted EPS stood at ₹52.69. Capital expenditure for FY25 was ₹1,31,107 crore, funded largely through internal operating cash flows of ₹1,62,480 crore.',
      },
      {
        pageNumber: 39,
        sectionTitle: 'Jio Platforms & Digital Services',
        content:
          'Jio Platforms Limited (JPL) generated FY25 revenue of ₹1,49,380 crore and EBITDA of ₹63,880 crore, marking an EBITDA margin of 42.76%. Total subscriber base crossed 488.2 million with 178 million True5G users carrying 45% of total wireless data traffic. Average Revenue Per User (ARPU) climbed to ₹206.2 per month in Q4 FY25 following the July 2024 tariff revision, up from ₹181.7 in the prior year.',
      },
      {
        pageNumber: 54,
        sectionTitle: 'Reliance Retail Ventures Performance',
        content:
          'Reliance Retail delivered gross revenue of ₹3,30,870 crore in FY25 with EBITDA of ₹25,053 crore (EBITDA margin 7.57%). The retail footprint expanded to 19,340 stores across 79.4 million sq. ft. of retail space. Digital commerce and new commerce channels contributed 18% of total retail revenue, supported by JioMart hyperlocal fulfillment and AJIO fashion platform.',
      },
      {
        pageNumber: 78,
        sectionTitle: 'Oil-to-Chemicals (O2C) & New Energy',
        content:
          'Oil-to-Chemicals (O2C) segment posted FY25 revenue of ₹6,26,921 crore and segment EBITDA of ₹54,988 crore amid volatile Singapore complex refining cracks and downstream petrochemical spreads. Jamnagar refinery throughput remained at 71.2 MMT. Under New Energy, commissioning commenced for the 10 GW solar PV module and cell gigafactory in Jamnagar alongside electrolyzer manufacturing lines.',
      },
      {
        pageNumber: 124,
        sectionTitle: 'Balance Sheet, Net Debt & Leverage',
        content:
          'As of March 31, 2025, Total Shareholders Equity stood at ₹8,43,200 crore (Book Value Per Share ₹623.10). Gross debt was ₹3,47,530 crore offset by cash and marketable securities of ₹2,30,447 crore, resulting in Net Debt of ₹1,17,083 crore and a Net Debt-to-EBITDA ratio of 0.64x. Gross Debt-to-Equity ratio stood at 0.41x.',
      },
    ],
  },
  {
    id: 'hdfcbank-fy25',
    companyName: 'HDFC Bank Ltd.',
    ticker: 'HDFCBANK',
    exchange: 'NSE',
    fiscalYear: 'FY 2024-25',
    reportTitle: 'HDFC Bank Annual Report FY25',
    sector: 'Banking & Financial Services',
    keyMetrics: {
      revenue: '₹1,22,670 Cr (NII)',
      operatingMetricLabel: 'Core NIM',
      operatingMetricValue: '3.46%',
      eps: '₹88.13',
      roe: '14.8%',
    },
    pages: [
      {
        pageNumber: 22,
        sectionTitle: 'Net Interest Income & Profitability',
        content:
          'HDFC Bank reported Net Interest Income (NII) of ₹1,22,670 crore in FY25, an increase of 13.0% over FY24. Core Net Interest Margin (NIM) on total assets stabilized at 3.46% as high-cost erstwhile HDFC Ltd. borrowings were progressively replaced by granular retail deposits. Standalone Profit After Tax (PAT) reached ₹67,347 crore, yielding a Return on Assets (ROA) of 1.91% and Return on Equity (ROE) of 14.8%. Diluted EPS was ₹88.13.',
      },
      {
        pageNumber: 44,
        sectionTitle: 'Deposits, Advances & LDR Normalization',
        content:
          'Total deposits grew 14.1% YoY to ₹27,14,715 crore as of March 31, 2025, with CASA (Current Account and Savings Account) ratio standing at 34.8%. Gross advances expanded more moderately at 5.4% YoY to ₹26,43,500 crore as the bank prioritized reducing its Credit-to-Deposit (CD / LDR) ratio from 104% post-merger down to 96.5%. Retail loans accounted for 47% of the funded book.',
      },
      {
        pageNumber: 68,
        sectionTitle: 'Asset Quality & Provision Coverage',
        content:
          'Asset quality remained among the strongest in Indian banking. Gross Non-Performing Assets (GNPA) stood at 1.33% of gross advances (₹35,158 crore), while Net NPA (NNPA) remained tightly controlled at 0.43%. Specific Provision Coverage Ratio (PCR) stood at 68.1%, complemented by ₹26,400 crore in floating and contingent provisions.',
      },
      {
        pageNumber: 95,
        sectionTitle: 'Capital Adequacy & Branch Network',
        content:
          'Capital Adequacy Ratio (CAR) under Basel III stood at 19.6%, with Common Equity Tier 1 (CET-1) ratio at 17.2%, comfortably above the regulatory minimum of 11.7%. Book Value Per Share (BVPS) as of March 31, 2025 was ₹649.80 on total shareholders equity of ₹4,96,564 crore. The distribution network reached 9,455 branches and 21,139 ATMs across 4,150 cities and towns in India.',
      },
    ],
  },
  {
    id: 'infy-fy25',
    companyName: 'Infosys Ltd.',
    ticker: 'INFY',
    exchange: 'NSE',
    fiscalYear: 'FY 2024-25',
    reportTitle: 'Infosys Integrated Annual Report FY25',
    sector: 'IT Services & Digital Transformation',
    keyMetrics: {
      revenue: '₹1,62,990 Cr',
      operatingMetricLabel: 'Operating Margin',
      operatingMetricValue: '21.10%',
      eps: '₹64.50',
      roe: '29.6%',
    },
    pages: [
      {
        pageNumber: 16,
        sectionTitle: 'Revenue, Margin & Guidance Overview',
        content:
          'Infosys Limited posted FY25 consolidated revenue of ₹1,62,990 crore compared to ₹1,53,670 crore in FY24, achieving 6.06% INR growth and 4.2% constant-currency growth. Operating profit (EBIT) stood at ₹34,391 crore with an operating margin of 21.10% under Project Maximus efficiency gains. Net Profit (PAT) reached ₹26,750 crore (net margin 16.41%) and Diluted EPS stood at ₹64.50. Large deal Total Contract Value (TCV) reached $11.6 billion with 56% net-new wins.',
      },
      {
        pageNumber: 42,
        sectionTitle: 'Topaz AI & Cloud Capabilities',
        content:
          'Infosys Topaz generative AI and Cobalt cloud platforms drove enterprise transformation mandates across Financial Services (27.8% of revenue), Retail (13.9%), and Energy & Utilities (13.4%). Over 2,75,000 employees completed AI-aware and generative AI certification tracks, while active AI agents were deployed across 300+ client engagements.',
      },
      {
        pageNumber: 88,
        sectionTitle: 'Free Cash Flow, Attrition & Capital Return',
        content:
          'Free Cash Flow (FCF) reached an all-time high of ₹34,200 crore, representing 127.8% conversion of net profit. LTM voluntary attrition stood at 14.1% across a total headcount of 3,23,578 employees. Shareholders Equity closed at ₹92,410 crore with Return on Equity (ROE) at 29.6%, zero long-term debt (Debt-to-Equity 0.00x), and 85% of FCF committed to shareholder dividends and buybacks.',
      },
    ],
  },
];

export const GOLDEN_EVAL_CASES: EvalTestCase[] = [
  {
    id: 'eval-1',
    documentId: 'tcs-fy25',
    ticker: 'TCS',
    query: 'What was TCS operating margin and utilization rate in FY25?',
    expectedSectionTitle: 'Operating Margin & Cost Structure',
    expectedKeywords: ['24.30%', '83.4%', 'EBIT'],
    difficulty: 'Direct Fact',
  },
  {
    id: 'eval-2',
    documentId: 'tcs-fy25',
    ticker: 'TCS',
    query: 'What is the LTM attrition rate and total employee headcount at TCS?',
    expectedSectionTitle: 'Human Capital & Attrition Metrics',
    expectedKeywords: ['13.3%', '6,07,979'],
    difficulty: 'Direct Fact',
  },
  {
    id: 'eval-3',
    documentId: 'tcs-fy25',
    ticker: 'TCS',
    query: 'What is TCS Return on Equity, Debt-to-Equity, and dividend payout per share?',
    expectedSectionTitle: 'Balance Sheet, Equity & Capital Allocation',
    expectedKeywords: ['52.4%', '0.00x', '126'],
    difficulty: 'Multi-Metric',
  },
  {
    id: 'eval-4',
    documentId: 'reliance-fy25',
    ticker: 'RELIANCE',
    query: 'How much ARPU and subscriber base did Jio Platforms reach in FY25?',
    expectedSectionTitle: 'Jio Platforms & Digital Services',
    expectedKeywords: ['206.2', '488.2 million'],
    difficulty: 'Direct Fact',
  },
  {
    id: 'eval-5',
    documentId: 'reliance-fy25',
    ticker: 'RELIANCE',
    query: 'What was Reliance Net Debt-to-EBITDA and gross debt as of March 2025?',
    expectedSectionTitle: 'Balance Sheet, Net Debt & Leverage',
    expectedKeywords: ['0.64x', '3,47,530'],
    difficulty: 'Financial Terminology',
  },
  {
    id: 'eval-6',
    documentId: 'reliance-fy25',
    ticker: 'RELIANCE',
    query: 'What is the store count and EBITDA margin of Reliance Retail?',
    expectedSectionTitle: 'Reliance Retail Ventures Performance',
    expectedKeywords: ['19,340', '7.57%'],
    difficulty: 'Multi-Metric',
  },
  {
    id: 'eval-7',
    documentId: 'hdfcbank-fy25',
    ticker: 'HDFCBANK',
    query: 'What were HDFC Bank GNPA, NNPA, and Provision Coverage Ratio?',
    expectedSectionTitle: 'Asset Quality & Provision Coverage',
    expectedKeywords: ['1.33%', '0.43%', '68.1%'],
    difficulty: 'Financial Terminology',
  },
  {
    id: 'eval-8',
    documentId: 'hdfcbank-fy25',
    ticker: 'HDFCBANK',
    query: 'How did HDFC Bank normalize its Credit-to-Deposit LDR ratio and CASA?',
    expectedSectionTitle: 'Deposits, Advances & LDR Normalization',
    expectedKeywords: ['96.5%', '34.8%'],
    difficulty: 'Financial Terminology',
  },
  {
    id: 'eval-9',
    documentId: 'hdfcbank-fy25',
    ticker: 'HDFCBANK',
    query: 'What is HDFC Bank Basel III Capital Adequacy Ratio and CET-1?',
    expectedSectionTitle: 'Capital Adequacy & Branch Network',
    expectedKeywords: ['19.6%', '17.2%'],
    difficulty: 'Direct Fact',
  },
  {
    id: 'eval-10',
    documentId: 'infy-fy25',
    ticker: 'INFY',
    query: 'What was Infosys operating margin under Project Maximus and large deal TCV in FY25?',
    expectedSectionTitle: 'Revenue, Margin & Guidance Overview',
    expectedKeywords: ['21.10%', '11.6 billion'],
    difficulty: 'Multi-Metric',
  },
  {
    id: 'eval-11',
    documentId: 'infy-fy25',
    ticker: 'INFY',
    query: 'How many employees were certified in Infosys Topaz AI and Cobalt cloud?',
    expectedSectionTitle: 'Topaz AI & Cloud Capabilities',
    expectedKeywords: ['Topaz', '2,75,000'],
    difficulty: 'Direct Fact',
  },
  {
    id: 'eval-12',
    documentId: 'infy-fy25',
    ticker: 'INFY',
    query: 'What was Infosys Free Cash Flow conversion and LTM attrition rate in FY25?',
    expectedSectionTitle: 'Free Cash Flow, Attrition & Capital Return',
    expectedKeywords: ['127.8%', '14.1%'],
    difficulty: 'Financial Terminology',
  },
];
