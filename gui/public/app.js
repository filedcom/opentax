'use strict';

const state = {
  version: '',
  catalog: null,
  returns: [],
  activeReturnId: null,
  activeReturn: null,
  activeStep: 'profile',
  nodeSchemas: new Map(),
  validationResult: null,
  sessionExports: [],
  nodeSearchQuery: '',
};

const modalState = {
  mode: 'add', // 'add' | 'edit'
  nodeType: null,
  entryId: null,
  schema: null,
  draftData: {},
  activeTab: 'guided',
};

// Curated IRS-friendly definitions for the core 1040 workflow forms
const CURATED_FORMS = {
  w2: {
    title: 'Form W-2 — Wage and Tax Statement',
    subtitle: 'Enter wages and taxes withheld from your employer W-2.',
    summary: (f) => `${f.employer_name || 'Employer'} · Wages ${fmtMoney(f.box1_wages)} · Fed Withheld ${fmtMoney(f.box2_fed_withheld)}`,
    groups: [
      {
        title: 'Employer & Employee Identification',
        fields: [
          { key: 'employer_name', label: 'Employer Name', type: 'text', placeholder: 'Acme Corp' },
          { key: 'employer_ein', label: 'Employer EIN (Required for PDF/MeF)', type: 'text', placeholder: '12-3456789' },
          { key: 'employee_ssn', label: 'Employee SSN (Required for PDF/MeF)', type: 'text', placeholder: '123-45-6789' },
          { key: 'employer_address_line1', label: 'Employer Street Address', type: 'text', placeholder: '123 Main St' },
          { key: 'employer_address_city', label: 'Employer City', type: 'text' },
          { key: 'employer_address_state', label: 'Employer State', type: 'text', placeholder: 'CA' },
          { key: 'employer_address_zip', label: 'Employer ZIP', type: 'text', placeholder: '94105' },
        ],
      },
      {
        title: 'Federal Wages & Taxes (Boxes 1–11)',
        fields: [
          { key: 'box1_wages', label: 'Box 1 — Wages, tips, other comp.', type: 'number', required: true },
          { key: 'box2_fed_withheld', label: 'Box 2 — Federal income tax withheld', type: 'number', required: true },
          { key: 'box3_ss_wages', label: 'Box 3 — Social security wages', type: 'number' },
          { key: 'box4_ss_withheld', label: 'Box 4 — Social security tax withheld', type: 'number' },
          { key: 'box5_medicare_wages', label: 'Box 5 — Medicare wages and tips', type: 'number' },
          { key: 'box6_medicare_withheld', label: 'Box 6 — Medicare tax withheld', type: 'number' },
          { key: 'box7_ss_tips', label: 'Box 7 — Social security tips', type: 'number' },
          { key: 'box8_allocated_tips', label: 'Box 8 — Allocated tips', type: 'number' },
          { key: 'box10_dep_care', label: 'Box 10 — Dependent care benefits', type: 'number' },
          { key: 'box11_nonqual_plans', label: 'Box 11 — Nonqualified plans', type: 'number' },
        ],
      },
      {
        title: 'Box 13 Checkboxes & State Info (Boxes 15–20)',
        fields: [
          { key: 'box13_retirement_plan', label: 'Box 13 — Retirement plan', type: 'boolean' },
          { key: 'box13_statutory_employee', label: 'Box 13 — Statutory employee', type: 'boolean' },
          { key: 'box13_third_party_sick', label: 'Box 13 — Third-party sick pay', type: 'boolean' },
          { key: 'box15_state', label: 'Box 15 — State', type: 'text', placeholder: 'CA' },
          { key: 'box16_state_wages', label: 'Box 16 — State wages, tips, etc.', type: 'number' },
          { key: 'box17_state_withheld', label: 'Box 17 — State income tax', type: 'number' },
          { key: 'box18_local_wages', label: 'Box 18 — Local wages, tips, etc.', type: 'number' },
          { key: 'box19_local_withheld', label: 'Box 19 — Local income tax', type: 'number' },
          { key: 'box20_locality_name', label: 'Box 20 — Locality name', type: 'text' },
        ],
      },
    ],
  },
  f1099int: {
    title: 'Form 1099-INT — Interest Income',
    subtitle: 'Bank interest, savings, CDs, and Treasury interest.',
    summary: (f) => `${f.payer_name || 'Payer'} · Box 1 Interest ${fmtMoney(f.box1)} · Fed Withheld ${fmtMoney(f.box4)}`,
    groups: [
      {
        title: 'Payer & Interest Boxes',
        fields: [
          { key: 'payer_name', label: 'Payer Name', type: 'text', required: true },
          { key: 'payer_tin', label: 'Payer TIN (Required for PDF/MeF)', type: 'text', placeholder: '12-3456789' },
          { key: 'recipient_tin', label: 'Recipient SSN/TIN (9 digits, req. for PDF/MeF)', type: 'text', placeholder: '123456789' },
          { key: 'box1', label: 'Box 1 — Interest income', type: 'number' },
          { key: 'box2', label: 'Box 2 — Early withdrawal penalty', type: 'number' },
          { key: 'box3', label: 'Box 3 — Interest on U.S. Savings Bonds & Treasury', type: 'number' },
          { key: 'box4', label: 'Box 4 — Federal income tax withheld', type: 'number' },
          { key: 'box6', label: 'Box 6 — Foreign tax paid', type: 'number' },
          { key: 'box8', label: 'Box 8 — Tax-exempt interest', type: 'number' },
          { key: 'box9', label: 'Box 9 — Specified private activity bond interest', type: 'number' },
        ],
      },
    ],
  },
  f1099div: {
    title: 'Form 1099-DIV — Dividends and Distributions',
    subtitle: 'Ordinary dividends, qualified dividends, and capital gain distributions.',
    summary: (f) => `${f.payerName || 'Broker'} · Ordinary ${fmtMoney(f.box1a)} · Qualified ${fmtMoney(f.box1b)}`,
    groups: [
      {
        title: 'Payer & Dividend Amounts',
        fields: [
          { key: 'payerName', label: 'Payer Name', type: 'text' },
          { key: 'payerTin', label: 'Payer TIN', type: 'text' },
          { key: 'box1a', label: 'Box 1a — Total ordinary dividends', type: 'number', required: true },
          { key: 'box1b', label: 'Box 1b — Qualified dividends', type: 'number' },
          { key: 'box2a', label: 'Box 2a — Total capital gain distributions', type: 'number' },
          { key: 'box3', label: 'Box 3 — Nondividend distributions', type: 'number' },
          { key: 'box4', label: 'Box 4 — Federal income tax withheld', type: 'number' },
          { key: 'box5', label: 'Box 5 — Section 199A dividends', type: 'number' },
          { key: 'box7', label: 'Box 7 — Foreign tax paid', type: 'number' },
          { key: 'box12', label: 'Box 12 — Exempt-interest dividends', type: 'number' },
          { key: 'isNominee', label: 'Nominee distribution?', type: 'boolean' },
          { key: 'box11', label: 'Box 11 — FATCA filing requirement', type: 'boolean' },
        ],
      },
    ],
  },
  f1099nec: {
    title: 'Form 1099-NEC — Nonemployee Compensation',
    subtitle: 'Freelance, contractor, and gig income.',
    summary: (f) => `${f.payer_name || 'Client'} · Box 1 NEC ${fmtMoney(f.box1_nec)}`,
    groups: [
      {
        title: 'Payer & Compensation',
        fields: [
          { key: 'payer_name', label: 'Payer Name', type: 'text', required: true },
          { key: 'payer_tin', label: 'Payer TIN', type: 'text', required: true, placeholder: '12-3456789' },
          { key: 'box1_nec', label: 'Box 1 — Nonemployee compensation', type: 'number' },
          { key: 'box4_federal_withheld', label: 'Box 4 — Federal income tax withheld', type: 'number' },
          { key: 'schedule_c_business_reference', label: 'Schedule C Business Reference (optional)', type: 'text' },
          { key: 'box2_direct_sales', label: 'Box 2 — Direct sales >= $5,000', type: 'boolean' },
        ],
      },
    ],
  },
  f1099b: {
    title: 'Form 1099-B — Proceeds from Broker & Barter Transactions',
    subtitle: 'Stock, ETF, and asset sales routed to Form 8949 / Schedule D.',
    summary: (f) => `${f.description || 'Security'} · Proceeds ${fmtMoney(f.proceeds)} · Basis ${fmtMoney(f.cost_basis)}`,
    groups: [
      {
        title: 'Transaction Details',
        fields: [
          { key: 'part', label: 'Form 8949 Box/Part', type: 'select', options: [
            { value: 'A', label: 'A — Short-term, basis reported to IRS' },
            { value: 'B', label: 'B — Short-term, basis NOT reported to IRS' },
            { value: 'D', label: 'D — Long-term, basis reported to IRS' },
            { value: 'E', label: 'E — Long-term, basis NOT reported to IRS' },
          ], required: true },
          { key: 'description', label: 'Description of Property (e.g. 100 sh AAPL)', type: 'text', required: true },
          { key: 'date_acquired', label: 'Date Acquired (YYYY-MM-DD or VARIOUS)', type: 'text', required: true, placeholder: '2023-03-15' },
          { key: 'date_sold', label: 'Date Sold (YYYY-MM-DD)', type: 'text', required: true, placeholder: '2025-06-20' },
          { key: 'proceeds', label: 'Proceeds (Sales Price)', type: 'number', required: true },
          { key: 'cost_basis', label: 'Cost or Other Basis', type: 'number', required: true },
          { key: 'box1g_wash_sale_loss_disallowed', label: 'Box 1g — Wash sale loss disallowed', type: 'number' },
          { key: 'federal_withheld', label: 'Box 4 — Federal income tax withheld', type: 'number' },
          { key: 'adjustment_codes', label: 'Adjustment Codes (e.g. W, B)', type: 'text' },
          { key: 'adjustment_amount', label: 'Adjustment Amount', type: 'number' },
        ],
      },
    ],
  },
  f1099r: {
    title: 'Form 1099-R — Retirement Plan / IRA / Pension Distributions',
    subtitle: 'Distributions from pensions, annuities, retirement plans, or IRAs.',
    summary: (f) => `${f.payer_name || 'Custodian'} · Gross ${fmtMoney(f.box1_gross_distribution)} · Code ${f.box7_distribution_code || '—'}`,
    groups: [
      {
        title: 'Payer & Distribution Amounts',
        fields: [
          { key: 'payer_name', label: 'Payer Name', type: 'text', required: true },
          { key: 'payer_ein', label: 'Payer EIN', type: 'text', required: true, placeholder: '12-3456789' },
          { key: 'box1_gross_distribution', label: 'Box 1 — Gross distribution', type: 'number', required: true },
          { key: 'box2a_taxable_amount', label: 'Box 2a — Taxable amount', type: 'number' },
          { key: 'box4_federal_withheld', label: 'Box 4 — Federal income tax withheld', type: 'number' },
          { key: 'box5_employee_contributions', label: 'Box 5 — Employee contributions / Insurance', type: 'number' },
          { key: 'box7_distribution_code', label: 'Box 7 — Distribution code(s)', type: 'select', options: ['1','2','3','4','5','6','7','8','A','B','C','D','E','F','G','H','J','K','L','M','N','P','Q','R','S','T','U','V','W','Y'], required: true },
          { key: 'box2b_not_determined', label: 'Box 2b — Taxable amount not determined', type: 'boolean' },
          { key: 'box2b_total_dist', label: 'Box 2b — Total distribution', type: 'boolean' },
          { key: 'box7_ira_simple_indicator', label: 'Box 7 — IRA/SEP/SIMPLE checkbox', type: 'boolean' },
        ],
      },
    ],
  },
  f1099g: {
    title: 'Form 1099-G — Certain Government Payments',
    subtitle: 'Unemployment compensation and state/local income tax refunds.',
    summary: (f) => `${f.payer_name || 'Agency'} · Unemp ${fmtMoney(f.box_1_unemployment)} · State Refund ${fmtMoney(f.box_2_state_refund)}`,
    groups: [
      {
        title: 'Government Payment Details',
        fields: [
          { key: 'payer_name', label: 'Payer Name', type: 'text' },
          { key: 'box_1_unemployment', label: 'Box 1 — Unemployment compensation', type: 'number' },
          { key: 'box_2_state_refund', label: 'Box 2 — State or local income tax refunds', type: 'number' },
          { key: 'box_3_tax_year', label: 'Box 3 — Box 2 amount is for tax year', type: 'number', placeholder: '2024' },
          { key: 'box_4_federal_withheld', label: 'Box 4 — Federal income tax withheld', type: 'number' },
          { key: 'box_2_prior_year_itemized', label: 'Itemized deductions on prior year return?', type: 'boolean' },
        ],
      },
    ],
  },
  f1099k: {
    title: 'Form 1099-K — Payment Card & Third Party Network Transactions',
    subtitle: 'Stripe, PayPal, Venmo, Square, or marketplace gross payments.',
    summary: (f) => `${f.pse_name || 'PSE'} · Gross ${fmtMoney(f.box1a_gross_payments)}`,
    groups: [
      {
        title: 'PSE & Gross Payments',
        fields: [
          { key: 'pse_name', label: 'PSE Name', type: 'text', required: true },
          { key: 'pse_tin', label: 'PSE TIN', type: 'text' },
          { key: 'box1a_gross_payments', label: 'Box 1a — Gross amount of payment card/third party', type: 'number' },
          { key: 'box3_transaction_count', label: 'Box 3 — Number of payment transactions', type: 'number' },
          { key: 'box4_federal_withheld', label: 'Box 4 — Federal income tax withheld', type: 'number' },
          { key: 'schedule_c_business_reference', label: 'Schedule C Business Reference (optional)', type: 'text' },
        ],
      },
    ],
  },
  f1099m: {
    title: 'Form 1099-MISC — Miscellaneous Information',
    subtitle: 'Rents, royalties, prizes, awards, and other miscellaneous income.',
    summary: (f) => `${f.payer_name || 'Payer'} · Box 3 Other ${fmtMoney(f.box3_other_income)} · Rents ${fmtMoney(f.box1_rents)}`,
    groups: [
      {
        title: 'Payer & Boxes',
        fields: [
          { key: 'payer_name', label: 'Payer Name', type: 'text', required: true },
          { key: 'payer_tin', label: 'Payer TIN', type: 'text', required: true, placeholder: '12-3456789' },
          { key: 'recipient_tin', label: 'Recipient TIN', type: 'text', required: true, placeholder: '123-45-6789' },
          { key: 'box1_rents', label: 'Box 1 — Rents', type: 'number' },
          { key: 'box2_royalties', label: 'Box 2 — Royalties', type: 'number' },
          { key: 'box3_other_income', label: 'Box 3 — Other income', type: 'number' },
          { key: 'box4_federal_withheld', label: 'Box 4 — Federal income tax withheld', type: 'number' },
        ],
      },
    ],
  },
  ssa1099: {
    title: 'Form SSA-1099 — Social Security Benefit Statement',
    subtitle: 'Social Security retirement, survivor, or disability benefits.',
    summary: (f) => `Social Security · Net Benefits ${fmtMoney(f.box5_net_benefits ?? f.box3_gross_benefits)}`,
    groups: [
      {
        title: 'Benefit Summary',
        fields: [
          { key: 'box3_gross_benefits', label: 'Box 3 — Benefits paid', type: 'number', required: true },
          { key: 'box4_repaid', label: 'Box 4 — Benefits repaid to SSA', type: 'number' },
          { key: 'box5_net_benefits', label: 'Box 5 — Net benefits (Box 3 minus Box 4)', type: 'number' },
          { key: 'box6_federal_withheld', label: 'Box 6 — Voluntary federal income tax withheld', type: 'number' },
        ],
      },
    ],
  },
  w2g: {
    title: 'Form W-2G — Certain Gambling Winnings',
    subtitle: 'Report gambling winnings and withholding.',
    summary: (f) => `${f.payer_name || 'Payer'} · Winnings ${fmtMoney(f.box1_winnings)}`,
    groups: [
      {
        title: 'Gambling Winnings',
        fields: [
          { key: 'payer_name', label: 'Payer Name', type: 'text' },
          { key: 'box1_winnings', label: 'Box 1 — Reportable winnings', type: 'number' },
          { key: 'box3_type_of_wager', label: 'Box 3 — Type of wager', type: 'text' },
          { key: 'box4_federal_withheld', label: 'Box 4 — Federal income tax withheld', type: 'number' },
        ],
      },
    ],
  },
  schedule_c: {
    title: 'Schedule C — Profit or Loss From Business',
    subtitle: 'Sole proprietorship or independent contractor business income & expenses.',
    summary: (f) => `${f.line_c_business_name || f.line_a_principal_business || 'Business'} · Gross ${fmtMoney(f.line_1_gross_receipts)}`,
    groups: [
      {
        title: 'Business Profile',
        fields: [
          { key: 'line_a_principal_business', label: 'Line A — Principal business or profession', type: 'text', required: true, placeholder: 'Software Consulting' },
          { key: 'line_b_business_code', label: 'Line B — Business code (NAICS 6-digit)', type: 'text', required: true, placeholder: '541511' },
          { key: 'line_c_business_name', label: 'Line C — Business name', type: 'text' },
          { key: 'line_d_ein', label: 'Line D — Employer ID number (EIN)', type: 'text' },
          { key: 'line_f_accounting_method', label: 'Line F — Accounting method', type: 'select', options: ['cash', 'accrual', 'other'], required: true },
          { key: 'line_g_material_participation', label: 'Line G — Did you materially participate?', type: 'boolean' },
        ],
      },
      {
        title: 'Part I — Income',
        fields: [
          { key: 'line_1_gross_receipts', label: 'Line 1 — Gross receipts or sales', type: 'number', required: true },
          { key: 'line_2_returns_allowances', label: 'Line 2 — Returns and allowances', type: 'number' },
          { key: 'line_6_other_income', label: 'Line 6 — Other income', type: 'number' },
        ],
      },
      {
        title: 'Part II — Expenses',
        fields: [
          { key: 'line_8_advertising', label: 'Line 8 — Advertising', type: 'number' },
          { key: 'line_9_car_truck_expenses', label: 'Line 9 — Car and truck expenses', type: 'number' },
          { key: 'line_10_commissions_fees', label: 'Line 10 — Commissions and fees', type: 'number' },
          { key: 'line_11_contract_labor', label: 'Line 11 — Contract labor', type: 'number' },
          { key: 'line_13_depreciation', label: 'Line 13 — Depreciation & Sec. 179', type: 'number' },
          { key: 'line_15_insurance', label: 'Line 15 — Insurance (other than health)', type: 'number' },
          { key: 'line_17_professional_services', label: 'Line 17 — Legal and professional services', type: 'number' },
          { key: 'line_18_office_expense', label: 'Line 18 — Office expense', type: 'number' },
          { key: 'line_20b_rent_other', label: 'Line 20b — Rent or lease (other business property)', type: 'number' },
          { key: 'line_21_repairs', label: 'Line 21 — Repairs and maintenance', type: 'number' },
          { key: 'line_22_supplies', label: 'Line 22 — Supplies', type: 'number' },
          { key: 'line_23_taxes_licenses', label: 'Line 23 — Taxes and licenses', type: 'number' },
          { key: 'line_24a_travel', label: 'Line 24a — Travel', type: 'number' },
          { key: 'line_24b_meals', label: 'Line 24b — Deductible meals', type: 'number' },
          { key: 'line_25_utilities', label: 'Line 25 — Utilities', type: 'number' },
          { key: 'line_26_wages', label: 'Line 26 — Wages', type: 'number' },
          { key: 'line_27b_other_expenses', label: 'Line 27b — Other expenses', type: 'number' },
          { key: 'line_30_home_office', label: 'Line 30 — Business use of home', type: 'number' },
        ],
      },
    ],
  },
  schedule_a: {
    title: 'Schedule A — Itemized Deductions',
    subtitle: 'Medical expenses, SALT taxes, mortgage interest, and charitable gifts.',
    summary: (f) => `SALT ${fmtMoney((f.line_5a_state_income_tax || 0) + (f.line_5b_real_estate_tax || 0))} · Mortgage ${fmtMoney(f.line_8a_mortgage_interest_1098)} · Charity ${fmtMoney(f.line_11_cash_contributions)}`,
    groups: [
      {
        title: 'Medical, Taxes & Interest',
        fields: [
          { key: 'line_1_medical', label: 'Line 1 — Medical and dental expenses', type: 'number' },
          { key: 'line_5a_state_income_tax', label: 'Line 5a — State and local income taxes', type: 'number' },
          { key: 'line_5a_sales_tax', label: 'Line 5a — General sales taxes (if elected)', type: 'number' },
          { key: 'line_5b_real_estate_tax', label: 'Line 5b — State and local real estate taxes', type: 'number' },
          { key: 'line_5c_personal_property_tax', label: 'Line 5c — Personal property taxes', type: 'number' },
          { key: 'line_8a_mortgage_interest_1098', label: 'Line 8a — Home mortgage interest & points (Form 1098)', type: 'number' },
          { key: 'line_8b_mortgage_interest_no_1098', label: 'Line 8b — Home mortgage interest not on 1098', type: 'number' },
          { key: 'line_9_investment_interest', label: 'Line 9 — Investment interest', type: 'number' },
        ],
      },
      {
        title: 'Charitable Contributions & Other',
        fields: [
          { key: 'line_11_cash_contributions', label: 'Line 11 — Gifts by cash or check', type: 'number' },
          { key: 'line_12_noncash_contributions', label: 'Line 12 — Other than by cash or check', type: 'number' },
          { key: 'line_13_contribution_carryover', label: 'Line 13 — Carryover from prior year', type: 'number' },
          { key: 'line_16_other_deductions', label: 'Line 16 — Other itemized deductions', type: 'number' },
          { key: 'force_itemized', label: 'Force itemized deduction even if lower than standard', type: 'boolean' },
          { key: 'force_standard', label: 'Force standard deduction', type: 'boolean' },
        ],
      },
    ],
  },
  f1098: {
    title: 'Form 1098 — Mortgage Interest Statement',
    subtitle: 'Home mortgage interest, points, and mortgage insurance premiums.',
    summary: (f) => `${f.lender_name || 'Lender'} · Interest ${fmtMoney(f.box1_mortgage_interest)}`,
    groups: [
      {
        title: 'Mortgage Details',
        fields: [
          { key: 'lender_name', label: 'Lender Name', type: 'text' },
          { key: 'box1_mortgage_interest', label: 'Box 1 — Mortgage interest received', type: 'number', required: true },
          { key: 'box2_outstanding_principal', label: 'Box 2 — Outstanding mortgage principal', type: 'number' },
          { key: 'box3_origination_date', label: 'Box 3 — Mortgage origination date (YYYY-MM-DD)', type: 'text' },
          { key: 'box5_mip', label: 'Box 5 — Mortgage insurance premiums', type: 'number' },
          { key: 'box6_points_paid', label: 'Box 6 — Points paid on purchase of principal residence', type: 'number' },
        ],
      },
    ],
  },
  f1098e: {
    title: 'Form 1098-E — Student Loan Interest Statement',
    subtitle: 'Up to $2,500 above-the-line adjustment for student loan interest paid.',
    summary: (f) => `${f.lender_name || 'Servicer'} · Interest ${fmtMoney(f.box1_student_loan_interest)}`,
    groups: [
      {
        title: 'Student Loan Interest',
        fields: [
          { key: 'lender_name', label: 'Lender / Servicer Name', type: 'text' },
          { key: 'box1_student_loan_interest', label: 'Box 1 — Student loan interest received by lender', type: 'number', required: true },
        ],
      },
    ],
  },
  f8863: {
    title: 'Form 8863 / 1098-T — Education Credits (AOTC & Lifetime Learning)',
    subtitle: 'Qualified tuition and education expenses.',
    summary: (f) => `${f.student_name || 'Student'} (${(f.credit_type || 'aoc').toUpperCase()}) · Expenses ${fmtMoney(f.aoc_adjusted_expenses || f.llc_adjusted_expenses)}`,
    groups: [
      {
        title: 'Student & Credit Type',
        fields: [
          { key: 'credit_type', label: 'Credit Type', type: 'select', options: [
            { value: 'aoc', label: 'aoc — American Opportunity Credit' },
            { value: 'llc', label: 'llc — Lifetime Learning Credit' },
          ], required: true },
          { key: 'student_name', label: 'Student Name', type: 'text', required: true },
          { key: 'student_ssn', label: 'Student SSN', type: 'text', placeholder: '123-45-6789' },
          { key: 'institution_a_name', label: 'Institution Name', type: 'text' },
          { key: 'institution_a_ein', label: 'Institution EIN', type: 'text' },
          { key: 'institution_a_1098t_received', label: 'Received Form 1098-T?', type: 'boolean' },
        ],
      },
      {
        title: 'Qualified Expenses & Eligibility',
        fields: [
          { key: 'aoc_adjusted_expenses', label: 'AOTC Qualified Adjusted Expenses', type: 'number' },
          { key: 'llc_adjusted_expenses', label: 'LLC Qualified Adjusted Expenses', type: 'number' },
          { key: 'enrolled_half_time', label: 'Enrolled at least half-time?', type: 'boolean' },
          { key: 'completed_4_years_postsec', label: 'Completed 4 years of post-secondary education before tax year?', type: 'boolean' },
        ],
      },
    ],
  },
  f1095a: {
    title: 'Form 1095-A — Health Insurance Marketplace Statement',
    subtitle: 'ACA Marketplace premiums, SLCSP, and Advance Premium Tax Credit.',
    summary: (f) => `${f.issuer_name || 'Marketplace'} · Annual Premium ${fmtMoney(f.annual_premium)}`,
    groups: [
      {
        title: 'Marketplace Annual Totals',
        fields: [
          { key: 'issuer_name', label: 'Marketplace / Issuer Name', type: 'text', required: true },
          { key: 'policy_number', label: 'Policy Number', type: 'text' },
          { key: 'coverage_state', label: 'Coverage State', type: 'text' },
          { key: 'annual_premium', label: 'Annual Enrollment Premiums (Line 33A)', type: 'number' },
          { key: 'annual_slcsp', label: 'Annual SLCSP Premium (Line 33B)', type: 'number' },
          { key: 'annual_aptc', label: 'Annual Advance PTC (Line 33C)', type: 'number' },
        ],
      },
    ],
  },
  f2441: {
    title: 'Form 2441 — Child and Dependent Care Expenses',
    subtitle: 'Daycare, preschool, or after-school care expenses.',
    summary: (f) => `${f.qualifying_person_count || 1} Qualifying Person(s) · Expenses ${fmtMoney(f.qualifying_expenses_paid)}`,
    groups: [
      {
        title: 'Dependent Care Summary',
        fields: [
          { key: 'qualifying_person_count', label: 'Number of Qualifying Persons', type: 'number' },
          { key: 'qualifying_expenses_paid', label: 'Qualified Care Expenses Paid', type: 'number' },
          { key: 'employer_dep_care_benefits', label: 'Employer Dependent Care Benefits', type: 'number' },
          { key: 'taxpayer_is_full_time_student', label: 'Taxpayer full-time student?', type: 'boolean' },
          { key: 'spouse_is_full_time_student', label: 'Spouse full-time student?', type: 'boolean' },
        ],
      },
    ],
  },
  form8889: {
    title: 'Form 8889 — Health Savings Accounts (HSAs)',
    subtitle: 'HSA contributions, employer contributions, and qualified distributions.',
    summary: (f) => `HSA · Contributions ${fmtMoney(f.taxpayer_hsa_contributions)} · Distributions ${fmtMoney(f.hsa_distributions)}`,
    groups: [
      {
        title: 'HSA Contributions & Distributions',
        fields: [
          { key: 'taxpayer_hsa_contributions', label: 'Taxpayer HSA contributions (other than employer)', type: 'number' },
          { key: 'employer_hsa_contributions', label: 'Employer HSA contributions (W-2 Box 12 Code W)', type: 'number' },
          { key: 'hsa_distributions', label: 'Total HSA distributions (1099-SA Box 1)', type: 'number' },
          { key: 'qualified_medical_expenses', label: 'Qualified medical expenses paid from HSA', type: 'number' },
          { key: 'age_55_or_older', label: 'Age 55 or older at end of tax year?', type: 'boolean' },
        ],
      },
    ],
  },
  ira_deduction_worksheet: {
    title: 'Traditional IRA Deduction Worksheet',
    subtitle: 'Calculate deductible traditional IRA contributions.',
    summary: (f) => `IRA Contribution ${fmtMoney(f.ira_contribution)}`,
    groups: [
      {
        title: 'Traditional IRA Details',
        fields: [
          { key: 'ira_contribution', label: 'Traditional IRA contributions made', type: 'number' },
          { key: 'covered_by_retirement_plan', label: 'Covered by a retirement plan at work?', type: 'boolean' },
          { key: 'spouse_active_participant', label: 'Spouse covered by a retirement plan?', type: 'boolean' },
          { key: 'age_50_or_older', label: 'Age 50 or older at year-end?', type: 'boolean' },
        ],
      },
    ],
  },
  f1040es: {
    title: 'Form 1040-ES — Estimated Tax Payments',
    subtitle: 'Quarterly federal estimated tax payments & prior-year overpayment applied.',
    summary: (f) => `Estimated Payments ${fmtMoney((f.payment_q1||0)+(f.payment_q2||0)+(f.payment_q3||0)+(f.payment_q4||0)+(f.applied_from_prior_year||0))}`,
    groups: [
      {
        title: 'Quarterly Payments',
        fields: [
          { key: 'applied_from_prior_year', label: 'Applied from prior year tax return', type: 'number' },
          { key: 'payment_q1', label: 'Q1 Estimated Payment (Apr 15)', type: 'number' },
          { key: 'payment_q2', label: 'Q2 Estimated Payment (Jun 15)', type: 'number' },
          { key: 'payment_q3', label: 'Q3 Estimated Payment (Sep 15)', type: 'number' },
          { key: 'payment_q4', label: 'Q4 Estimated Payment (Jan 15)', type: 'number' },
        ],
      },
    ],
  },
};

const INCOME_CATALOG = [
  { nodeType: 'w2', badge: 'W-2', title: 'Form W-2', desc: 'Wages, salaries, tips & withholding' },
  { nodeType: 'f1099int', badge: '1099-INT', title: 'Form 1099-INT', desc: 'Bank & Treasury interest income' },
  { nodeType: 'f1099div', badge: '1099-DIV', title: 'Form 1099-DIV', desc: 'Ordinary & qualified dividends' },
  { nodeType: 'f1099nec', badge: '1099-NEC', title: 'Form 1099-NEC', desc: 'Freelance & contractor compensation' },
  { nodeType: 'f1099b', badge: '1099-B', title: 'Form 1099-B', desc: 'Stock, ETF & capital asset sales' },
  { nodeType: 'f1099r', badge: '1099-R', title: 'Form 1099-R', desc: 'IRA, 401(k) & pension distributions' },
  { nodeType: 'schedule_c', badge: 'Sch C', title: 'Schedule C', desc: 'Sole proprietor business profit/loss' },
  { nodeType: 'f1099g', badge: '1099-G', title: 'Form 1099-G', desc: 'Unemployment & state tax refunds' },
  { nodeType: 'f1099k', badge: '1099-K', title: 'Form 1099-K', desc: 'Payment card & app transactions' },
  { nodeType: 'f1099m', badge: '1099-MISC', title: 'Form 1099-MISC', desc: 'Rents, royalties & other income' },
  { nodeType: 'ssa1099', badge: 'SSA-1099', title: 'Form SSA-1099', desc: 'Social Security benefits' },
  { nodeType: 'w2g', badge: 'W-2G', title: 'Form W-2G', desc: 'Gambling winnings & withholding' },
];

const DEDUCTION_CATALOG = [
  { nodeType: 'schedule_a', badge: 'Sch A', title: 'Schedule A', desc: 'Itemized deductions (SALT, mortgage, charity)' },
  { nodeType: 'f1098', badge: '1098', title: 'Form 1098', desc: 'Home mortgage interest statement' },
  { nodeType: 'f1098e', badge: '1098-E', title: 'Form 1098-E', desc: 'Student loan interest paid' },
  { nodeType: 'f8863', badge: '8863 / 1098-T', title: 'Education Credits', desc: 'AOTC & Lifetime Learning credits' },
  { nodeType: 'f1095a', badge: '1095-A', title: 'Form 1095-A', desc: 'ACA Marketplace health insurance' },
  { nodeType: 'f2441', badge: '2441', title: 'Form 2441', desc: 'Child & dependent care expenses' },
  { nodeType: 'form8889', badge: '8889', title: 'Form 8889 (HSA)', desc: 'Health Savings Account contributions' },
  { nodeType: 'ira_deduction_worksheet', badge: 'IRA', title: 'IRA Deduction', desc: 'Traditional IRA deductible contribution' },
  { nodeType: 'f1040es', badge: '1040-ES', title: 'Estimated Tax', desc: 'Quarterly estimated tax payments' },
  { nodeType: 'educator_expenses', badge: 'Educator', title: 'Educator Expenses', desc: 'K-12 teacher classroom expenses' },
  { nodeType: 'f5695', badge: '5695', title: 'Form 5695', desc: 'Residential clean energy credits' },
  { nodeType: 'f8936', badge: '8936', title: 'Form 8936', desc: 'Clean vehicle tax credit' },
];

const INCOME_TYPES = new Set([
  ...INCOME_CATALOG.map((c) => c.nodeType),
  'schedule_e', 'schedule_f', 'k1_partnership', 'k1_s_corp', 'k1_trust', 'f1099oid', 'f1099c', 'f1099patr', 'alimony_received', 'lump_sum_ss', 'rrb1099r', 'household_wages',
]);

// --- Utilities ---
function fmtMoney(val) {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) return '$0';
  const num = Number(val);
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return num < 0 ? `-$${formatted}` : `$${formatted}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg, type = 'info') {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4200);
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function fetchNodeSchema(nodeType, year = 2025) {
  const key = `${nodeType}:${year}`;
  if (state.nodeSchemas.has(key)) return state.nodeSchemas.get(key);
  const schema = await api(`/api/nodes/${encodeURIComponent(nodeType)}/schema?year=${year}`);
  state.nodeSchemas.set(key, schema);
  return schema;
}

// --- Initialization ---
async function init() {
  bindGlobalEvents();
  try {
    const [health, catalog] = await Promise.all([api('/api/health'), api('/api/nodes')]);
    state.version = health.version || 'opentax';
    state.catalog = catalog;
    document.getElementById('cliVersionBadge').textContent = state.version;
  } catch (err) {
    document.getElementById('cliVersionBadge').textContent = 'CLI Error';
    showToast(err.message, 'error');
  }
  await loadReturnsList();
}

function bindGlobalEvents() {
  document.getElementById('brandHomeBtn').addEventListener('click', showDashboard);
  document.getElementById('allReturnsBtn').addEventListener('click', showDashboard);
  document.getElementById('newReturnHeaderBtn').addEventListener('click', () => {
    showDashboard();
    document.getElementById('newReturnYear').focus();
  });
  document.getElementById('refreshReturnsBtn').addEventListener('click', loadReturnsList);

  document.getElementById('createReturnForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const year = Number(document.getElementById('newReturnYear').value);
    const form = document.getElementById('newReturnForm').value;
    try {
      const created = await api('/api/returns', {
        method: 'POST',
        body: JSON.stringify({ year, form }),
      });
      showToast(`Created ${year} ${form.toUpperCase()} return`, 'success');
      await openReturn(created.returnId);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('stepperNav').addEventListener('click', (e) => {
    const btn = e.target.closest('.step-btn');
    if (!btn) return;
    setStep(btn.dataset.step);
  });

  document.getElementById('quickReviewBtn').addEventListener('click', () => setStep('summary'));
  document.getElementById('quickValidateExportBtn').addEventListener('click', () => setStep('export'));

  // Form Modal events
  document.getElementById('modalCloseBtn').addEventListener('click', closeFormModal);
  document.getElementById('modalCancelBtn').addEventListener('click', closeFormModal);
  document.getElementById('modalSaveBtn').addEventListener('click', saveFormModal);
  document.getElementById('modalTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    switchModalTab(btn.dataset.tab);
  });

  // PDF Modal events
  document.getElementById('pdfModalCloseBtn').addEventListener('click', () => {
    document.getElementById('pdfModalBackdrop').classList.add('hidden');
    document.getElementById('pdfPreviewFrame').src = 'about:blank';
  });
}

// --- Dashboard ---
async function loadReturnsList() {
  const container = document.getElementById('returnsList');
  container.innerHTML = '<div class="empty-state">Loading saved returns…</div>';
  try {
    const data = await api('/api/returns');
    state.returns = data.returns || [];
    renderReturnsList();
  } catch (err) {
    container.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
  }
}

function renderReturnsList() {
  const container = document.getElementById('returnsList');
  if (state.returns.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        No saved tax returns yet. Use <strong>Start New Return</strong> above to begin a Form 1040.
      </div>`;
    return;
  }

  container.innerHTML = state.returns
    .map((r) => {
      const s = r.summary || {};
      const refund = Number(s.line35a_refund || 0);
      const owed = Number(s.line37_amount_owed || 0);
      const outcomeLabel = refund > 0 ? 'Refund' : owed > 0 ? 'Owed' : 'Net';
      const outcomeVal = refund > 0 ? fmtMoney(refund) : owed > 0 ? fmtMoney(owed) : '$0';
      const badgeClass = refund > 0 ? 'badge-green' : owed > 0 ? 'badge-amber' : '';
      const statusText = r.filingStatus ? r.filingStatus.toUpperCase() : 'NO STATUS';

      return `
        <article class="return-card">
          <div class="return-card-head">
            <div>
              <div class="return-card-title">${escapeHtml(r.taxpayerName || 'Untitled Taxpayer')}</div>
              <div class="return-card-sub">${r.year} · ${escapeHtml(r.formType.toUpperCase())} · ${r.formCount} form(s)</div>
            </div>
            <span class="badge badge-blue">${escapeHtml(statusText)}</span>
          </div>
          <div class="return-card-metrics">
            <div class="metric-item"><span>AGI</span><strong>${fmtMoney(s.line11_agi)}</strong></div>
            <div class="metric-item"><span>Total Tax</span><strong>${fmtMoney(s.line24_total_tax)}</strong></div>
            <div class="metric-item"><span>${outcomeLabel}</span><strong class="${badgeClass ? '' : ''}">${outcomeVal}</strong></div>
          </div>
          <div class="return-card-actions">
            <button class="btn btn-primary btn-sm" data-open-return="${escapeHtml(r.returnId)}" type="button">Open Return</button>
            <button class="btn btn-danger btn-sm" data-delete-return="${escapeHtml(r.returnId)}" type="button">Delete</button>
          </div>
        </article>
      `;
    })
    .join('');

  container.querySelectorAll('[data-open-return]').forEach((btn) => {
    btn.addEventListener('click', () => openReturn(btn.dataset.openReturn));
  });
  container.querySelectorAll('[data-delete-return]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.deleteReturn;
      if (!confirm('Delete this tax return permanently from .state/returns?')) return;
      try {
        await api(`/api/returns/${encodeURIComponent(id)}`, { method: 'DELETE' });
        showToast('Return deleted', 'success');
        await loadReturnsList();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function showDashboard() {
  state.activeReturnId = null;
  state.activeReturn = null;
  state.validationResult = null;
  document.getElementById('dashboardView').classList.remove('hidden');
  document.getElementById('workspaceView').classList.add('hidden');
  document.getElementById('activeReturnPill').classList.add('hidden');
  document.getElementById('allReturnsBtn').classList.add('hidden');
  loadReturnsList();
}

async function openReturn(returnId) {
  try {
    const details = await api(`/api/returns/${encodeURIComponent(returnId)}`);
    state.activeReturnId = returnId;
    state.activeReturn = details;
    state.validationResult = null;
    state.sessionExports = details.exports || [];
    document.getElementById('dashboardView').classList.add('hidden');
    document.getElementById('workspaceView').classList.remove('hidden');
    document.getElementById('activeReturnPill').classList.remove('hidden');
    document.getElementById('allReturnsBtn').classList.remove('hidden');
    setStep('profile');
    renderWorkspaceChrome();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function setStep(step) {
  state.activeStep = step;
  document.querySelectorAll('#stepperNav .step-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.step === step);
  });
  renderWorkspaceStep();
}

function renderWorkspaceChrome() {
  const ret = state.activeReturn;
  if (!ret) return;

  const general = ret.forms.find((f) => f.nodeType === 'general')?.fields || {};
  const fullName = [general.taxpayer_first_name, general.taxpayer_last_name].filter(Boolean).join(' ') || 'Untitled Return';
  document.getElementById('pillYear').textContent = ret.meta.year;
  document.getElementById('pillName').textContent = fullName;
  document.getElementById('pillId').textContent = ret.meta.returnId.slice(0, 8);

  // Rail forms list
  document.getElementById('railFormCount').textContent = String(ret.forms.length);
  const railList = document.getElementById('railFormsList');
  if (ret.forms.length === 0) {
    railList.innerHTML = '<div style="font-size:12px;color:var(--text-soft)">No forms added yet.</div>';
  } else {
    railList.innerHTML = ret.forms
      .map(
        (f) => `
      <div class="rail-form-item" data-rail-edit="${escapeHtml(f.id)}">
        <span><strong>${escapeHtml(f.nodeType)}</strong> <small style="color:var(--text-soft)">${escapeHtml(f.id)}</small></span>
        <span style="color:var(--primary)">Edit</span>
      </div>`
      )
      .join('');
    railList.querySelectorAll('[data-rail-edit]').forEach((el) => {
      el.addEventListener('click', () => {
        const entry = ret.forms.find((x) => x.id === el.dataset.railEdit);
        if (entry) {
          if (entry.nodeType === 'general') setStep('profile');
          else openEditFormModal(entry);
        }
      });
    });
  }

  // Live Summary Rail
  const comp = ret.computation || {};
  const lines = comp.lines || {};
  const summary = comp.summary || {};

  const refund = Number(lines.line35a_refund ?? summary.line35a_refund ?? 0);
  const owed = Number(lines.line37_amount_owed ?? summary.line37_amount_owed ?? 0);
  const outcomeBox = document.getElementById('summaryOutcomeBox');
  const outcomeLabel = document.getElementById('summaryOutcomeLabel');
  const outcomeAmt = document.getElementById('summaryOutcomeAmount');
  const outcomeSub = document.getElementById('summaryStatusBadge');

  outcomeBox.classList.remove('refund', 'owed', 'neutral');
  if (comp.error) {
    outcomeBox.classList.add('neutral');
    outcomeLabel.textContent = 'Awaiting Filing Status';
    outcomeAmt.textContent = '—';
    outcomeSub.textContent = 'Save Filing & Profile to start calculating';
  } else if (refund > 0) {
    outcomeBox.classList.add('refund');
    outcomeLabel.textContent = 'Estimated Federal Refund';
    outcomeAmt.textContent = fmtMoney(refund);
    outcomeSub.textContent = comp.complete ? 'Calculation Complete' : 'Partial Calculation';
  } else if (owed > 0) {
    outcomeBox.classList.add('owed');
    outcomeLabel.textContent = 'Estimated Balance Due';
    outcomeAmt.textContent = fmtMoney(owed);
    outcomeSub.textContent = comp.complete ? 'Calculation Complete' : 'Partial Calculation';
  } else {
    outcomeBox.classList.add('neutral');
    outcomeLabel.textContent = 'Estimated Refund / Due';
    outcomeAmt.textContent = '$0';
    outcomeSub.textContent = comp.complete ? 'Calculation Complete' : 'Add income or deductions';
  }

  document.getElementById('sumWages').textContent = fmtMoney(lines.line1z_total_wages ?? summary.line1z_total_wages);
  document.getElementById('sumTotalIncome').textContent = fmtMoney(lines.line9_total_income ?? summary.line9_total_income);
  document.getElementById('sumAdjustments').textContent = fmtMoney(lines.line10_adjustments);
  document.getElementById('sumAgi').textContent = fmtMoney(lines.line11_agi ?? summary.line11_agi);
  document.getElementById('sumDeductions').textContent = fmtMoney(lines.line12c_deduction_total ?? lines.line12a_standard_deduction);
  document.getElementById('sumTaxable').textContent = fmtMoney(lines.line15_taxable_income ?? summary.line15_taxable_income);
  document.getElementById('sumTotalTax').textContent = fmtMoney(lines.line24_total_tax ?? summary.line24_total_tax);
  document.getElementById('sumPayments').textContent = fmtMoney(lines.line33_total_payments ?? summary.line33_total_payments);

  const warnBox = document.getElementById('summaryWarningsBox');
  const warnings = comp.warnings || [];
  const failed = comp.failedNodes || [];
  if (warnings.length > 0 || failed.length > 0) {
    warnBox.classList.remove('hidden');
    warnBox.innerHTML = [
      ...warnings.map((w) => `<div>⚠ ${escapeHtml(typeof w === 'string' ? w : JSON.stringify(w))}</div>`),
      ...failed.map((fn) => `<div>✕ Node failed: <code>${escapeHtml(fn.nodeType || fn)}</code></div>`),
    ].join('');
  } else {
    warnBox.classList.add('hidden');
    warnBox.innerHTML = '';
  }
}

function renderWorkspaceStep() {
  const main = document.getElementById('workspaceMain');
  if (!state.activeReturn) return;
  switch (state.activeStep) {
    case 'profile':
      renderProfileStep(main);
      break;
    case 'income':
      renderIncomeStep(main);
      break;
    case 'deductions':
      renderDeductionsStep(main);
      break;
    case 'summary':
      renderSummaryStep(main);
      break;
    case 'export':
      renderExportStep(main);
      break;
  }
}

// --- Step 1: Profile (general) ---
function renderProfileStep(main) {
  const generalEntry = state.activeReturn.forms.find((f) => f.nodeType === 'general');
  const g = structuredClone(generalEntry?.fields || { filing_status: 'single', digital_assets: false, dependents: [] });
  if (!Array.isArray(g.dependents)) g.dependents = [];

  const statuses = [
    { val: 'single', title: 'Single', sub: 'Unmarried or legally separated' },
    { val: 'mfj', title: 'Married Filing Jointly', sub: 'Combined return with spouse' },
    { val: 'mfs', title: 'Married Filing Separately', sub: 'Separate returns' },
    { val: 'hoh', title: 'Head of Household', sub: 'Unmarried & paid >50% home costs' },
    { val: 'qss', title: 'Qualifying Surviving Spouse', sub: 'Spouse died within 2 years' },
  ];

  const showSpouse = g.filing_status === 'mfj' || g.filing_status === 'mfs';

  main.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <div>
          <h2>Step 1: Filing Status &amp; Taxpayer Profile</h2>
          <p>Sets your Form 1040 filing status, standard deduction, identity details, dependents, and refund bank account.</p>
        </div>
        ${generalEntry ? `<button class="btn btn-ghost btn-sm" id="profileAdvancedBtn" type="button">All General Fields / JSON</button>` : ''}
      </div>

      <form id="profileForm">
        <div class="subsection-title" style="margin-top:0">Filing Status</div>
        <div class="status-cards" id="filingStatusCards">
          ${statuses
            .map(
              (s) => `
            <button type="button" class="status-card ${g.filing_status === s.val ? 'selected' : ''}" data-status="${s.val}">
              <strong>${s.title}</strong>
              <span>${s.sub}</span>
            </button>`
            )
            .join('')}
        </div>
        <input type="hidden" name="filing_status" id="filingStatusInput" value="${escapeHtml(g.filing_status || 'single')}" />

        <div class="subsection-title">Primary Taxpayer</div>
        <div class="form-grid-3">
          <label class="field"><span>First Name</span><input type="text" name="taxpayer_first_name" value="${escapeHtml(g.taxpayer_first_name || '')}" placeholder="Jane" /></label>
          <label class="field"><span>Middle Initial</span><input type="text" name="taxpayer_middle_initial" maxlength="1" value="${escapeHtml(g.taxpayer_middle_initial || '')}" /></label>
          <label class="field"><span>Last Name</span><input type="text" name="taxpayer_last_name" value="${escapeHtml(g.taxpayer_last_name || '')}" placeholder="Doe" /></label>
          <label class="field"><span>SSN (Required for PDF/MeF)</span><input type="text" name="taxpayer_ssn" value="${escapeHtml(g.taxpayer_ssn || '')}" placeholder="123-45-6789" /></label>
          <label class="field"><span>Date of Birth</span><input type="date" name="taxpayer_dob" value="${escapeHtml(g.taxpayer_dob || '')}" /></label>
          <label class="field"><span>Occupation</span><input type="text" name="taxpayer_occupation" value="${escapeHtml(g.taxpayer_occupation || '')}" /></label>
          <label class="field"><span>Daytime Phone</span><input type="tel" name="taxpayer_daytime_phone" value="${escapeHtml(g.taxpayer_daytime_phone || '')}" /></label>
          <label class="field"><span>Email</span><input type="email" name="taxpayer_email" value="${escapeHtml(g.taxpayer_email || '')}" /></label>
          <label class="field"><span>IRS IP PIN (optional)</span><input type="text" name="taxpayer_ip_pin" value="${escapeHtml(g.taxpayer_ip_pin || '')}" /></label>
        </div>

        <div class="form-grid-3" style="margin-top:12px">
          <label class="checkbox-row"><input type="checkbox" name="taxpayer_age_65_or_older" ${g.taxpayer_age_65_or_older ? 'checked' : ''} /> Age 65 or older</label>
          <label class="checkbox-row"><input type="checkbox" name="taxpayer_blind" ${g.taxpayer_blind ? 'checked' : ''} /> Blind</label>
          <label class="checkbox-row"><input type="checkbox" name="taxpayer_can_be_claimed_as_dependent" ${g.taxpayer_can_be_claimed_as_dependent ? 'checked' : ''} /> Can be claimed as dependent</label>
        </div>

        <div id="spouseSection" class="${showSpouse ? '' : 'hidden'}">
          <div class="subsection-title">Spouse Information</div>
          <div class="form-grid-3">
            <label class="field"><span>Spouse First Name</span><input type="text" name="spouse_first_name" value="${escapeHtml(g.spouse_first_name || '')}" /></label>
            <label class="field"><span>Middle Initial</span><input type="text" name="spouse_middle_initial" maxlength="1" value="${escapeHtml(g.spouse_middle_initial || '')}" /></label>
            <label class="field"><span>Spouse Last Name</span><input type="text" name="spouse_last_name" value="${escapeHtml(g.spouse_last_name || '')}" /></label>
            <label class="field"><span>Spouse SSN</span><input type="text" name="spouse_ssn" value="${escapeHtml(g.spouse_ssn || '')}" placeholder="123-45-6789" /></label>
            <label class="field"><span>Spouse DOB</span><input type="date" name="spouse_dob" value="${escapeHtml(g.spouse_dob || '')}" /></label>
            <label class="field"><span>Spouse Occupation</span><input type="text" name="spouse_occupation" value="${escapeHtml(g.spouse_occupation || '')}" /></label>
          </div>
          <div class="form-grid-3" style="margin-top:12px">
            <label class="checkbox-row"><input type="checkbox" name="spouse_age_65_or_older" ${g.spouse_age_65_or_older ? 'checked' : ''} /> Spouse age 65+</label>
            <label class="checkbox-row"><input type="checkbox" name="spouse_blind" ${g.spouse_blind ? 'checked' : ''} /> Spouse blind</label>
            <label class="checkbox-row"><input type="checkbox" name="mfs_spouse_itemizing" ${g.mfs_spouse_itemizing ? 'checked' : ''} /> MFS: Spouse itemizes</label>
          </div>
        </div>

        <div class="subsection-title">Mailing Address</div>
        <div class="form-grid">
          <label class="field"><span>Street Address (Line 1)</span><input type="text" name="address_line1" value="${escapeHtml(g.address_line1 || '')}" placeholder="123 Main St" /></label>
          <label class="field"><span>Apt / Suite (Line 2)</span><input type="text" name="address_line2" value="${escapeHtml(g.address_line2 || '')}" /></label>
        </div>
        <div class="form-grid-3" style="margin-top:12px">
          <label class="field"><span>City</span><input type="text" name="address_city" value="${escapeHtml(g.address_city || '')}" /></label>
          <label class="field"><span>State (2-letter)</span><input type="text" name="address_state" maxlength="2" value="${escapeHtml(g.address_state || '')}" placeholder="CA" /></label>
          <label class="field"><span>ZIP Code</span><input type="text" name="address_zip" value="${escapeHtml(g.address_zip || '')}" placeholder="94105" /></label>
        </div>

        <div class="subsection-title">Form 1040 Questions &amp; Signatures</div>
        <div class="form-grid">
          <label class="checkbox-row">
            <input type="checkbox" name="digital_assets" ${g.digital_assets ? 'checked' : ''} />
            <span>Received, sold, or exchanged <strong>digital assets</strong> (crypto/NFTs)? (Checked = Yes, Unchecked = No)</span>
          </label>
          <label class="checkbox-row">
            <input type="checkbox" name="main_home_in_us_over_half_year" ${g.main_home_in_us_over_half_year !== false ? 'checked' : ''} />
            <span>Main home in the U.S. for more than half the year</span>
          </label>
          <label class="checkbox-row">
            <input type="checkbox" name="presidential_campaign_fund_taxpayer" ${g.presidential_campaign_fund_taxpayer ? 'checked' : ''} />
            <span>$3 Presidential Election Campaign Fund (Taxpayer)</span>
          </label>
          <label class="checkbox-row">
            <input type="checkbox" name="extension_filed" ${g.extension_filed ? 'checked' : ''} />
            <span>Filed Form 4868 extension</span>
          </label>
          <label class="field"><span>Self-Select Signature PIN (5 digits, for MeF)</span><input type="text" name="taxpayer_signature_pin" maxlength="5" value="${escapeHtml(g.taxpayer_signature_pin || '')}" placeholder="12345" /></label>
          <label class="field"><span>Prior Year AGI (optional e-file verification)</span><input type="number" step="any" name="taxpayer_prior_year_agi" value="${g.taxpayer_prior_year_agi ?? ''}" /></label>
        </div>

        <div class="subsection-title">
          <span>Dependents (<span id="depCountLabel">${g.dependents.length}</span>)</span>
          <button type="button" class="btn btn-secondary btn-sm" id="addDependentBtn">+ Add Dependent</button>
        </div>
        <div id="dependentsContainer"></div>

        <div class="subsection-title">Direct Deposit / Refund Bank Info (Optional)</div>
        <div class="form-grid-3">
          <label class="field"><span>Routing Number (9 digits)</span><input type="text" name="bank_routing_number" value="${escapeHtml(g.bank_routing_number || '')}" /></label>
          <label class="field"><span>Account Number</span><input type="text" name="bank_account_number" value="${escapeHtml(g.bank_account_number || '')}" /></label>
          <label class="field">
            <span>Account Type</span>
            <select name="bank_account_type">
              <option value="">None</option>
              <option value="checking" ${g.bank_account_type === 'checking' ? 'selected' : ''}>Checking</option>
              <option value="savings" ${g.bank_account_type === 'savings' ? 'selected' : ''}>Savings</option>
            </select>
          </label>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:24px;padding-top:16px;border-top:1px solid var(--border)">
          <button type="submit" class="btn btn-primary">Save Profile &amp; Recalculate</button>
          <button type="button" class="btn btn-secondary" id="nextToIncomeBtn">Continue to Income →</button>
        </div>
      </form>
    </div>
  `;

  // Filing status toggle
  main.querySelectorAll('#filingStatusCards .status-card').forEach((card) => {
    card.addEventListener('click', () => {
      main.querySelectorAll('#filingStatusCards .status-card').forEach((c) => c.classList.remove('selected'));
      card.classList.add('selected');
      const val = card.dataset.status;
      document.getElementById('filingStatusInput').value = val;
      document.getElementById('spouseSection').classList.toggle('hidden', val !== 'mfj' && val !== 'mfs');
    });
  });

  if (generalEntry) {
    document.getElementById('profileAdvancedBtn').addEventListener('click', () => openEditFormModal(generalEntry));
  }

  // Dependents manager
  const dependents = g.dependents;
  const renderDeps = () => {
    document.getElementById('depCountLabel').textContent = String(dependents.length);
    const box = document.getElementById('dependentsContainer');
    if (dependents.length === 0) {
      box.innerHTML = '<div class="empty-state" style="padding:16px">No dependents added.</div>';
      return;
    }
    box.innerHTML = dependents
      .map(
        (d, idx) => `
      <div class="dependent-row" data-dep-idx="${idx}">
        <div class="dependent-row-head">
          <strong>Dependent #${idx + 1}</strong>
          <button type="button" class="btn btn-danger btn-sm" data-remove-dep="${idx}">Remove</button>
        </div>
        <div class="form-grid-3">
          <label class="field"><span>First Name</span><input type="text" data-dep-field="first_name" value="${escapeHtml(d.first_name || '')}" required /></label>
          <label class="field"><span>Last Name</span><input type="text" data-dep-field="last_name" value="${escapeHtml(d.last_name || '')}" required /></label>
          <label class="field"><span>SSN</span><input type="text" data-dep-field="ssn" value="${escapeHtml(d.ssn || '')}" placeholder="123-45-6789" /></label>
          <label class="field"><span>Date of Birth</span><input type="date" data-dep-field="dob" value="${escapeHtml(d.dob || '')}" required /></label>
          <label class="field">
            <span>Relationship</span>
            <select data-dep-field="relationship">
              ${['son', 'daughter', 'stepchild', 'foster', 'sibling', 'grandchild', 'parent', 'other']
                .map((rel) => `<option value="${rel}" ${d.relationship === rel ? 'selected' : ''}>${rel}</option>`)
                .join('')}
            </select>
          </label>
          <label class="field"><span>Months in Home (0–12)</span><input type="number" min="0" max="12" data-dep-field="months_in_home" value="${d.months_in_home ?? 12}" /></label>
        </div>
      </div>`
      )
      .join('');

    box.querySelectorAll('[data-remove-dep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        dependents.splice(Number(btn.dataset.removeDep), 1);
        renderDeps();
      });
    });

    box.querySelectorAll('[data-dep-idx]').forEach((row) => {
      const idx = Number(row.dataset.depIdx);
      row.querySelectorAll('[data-dep-field]').forEach((input) => {
        input.addEventListener('input', () => {
          const field = input.dataset.depField;
          dependents[idx][field] = input.type === 'number' ? Number(input.value || 0) : input.value;
        });
      });
    });
  };
  renderDeps();

  document.getElementById('addDependentBtn').addEventListener('click', () => {
    dependents.push({ first_name: '', last_name: '', ssn: '', dob: '', relationship: 'son', months_in_home: 12 });
    renderDeps();
  });

  const saveProfile = async () => {
    const formEl = document.getElementById('profileForm');
    const fd = new FormData(formEl);
    const payload = { ...g };

    const textKeys = [
      'filing_status', 'taxpayer_first_name', 'taxpayer_middle_initial', 'taxpayer_last_name',
      'taxpayer_ssn', 'taxpayer_dob', 'taxpayer_occupation', 'taxpayer_daytime_phone', 'taxpayer_email', 'taxpayer_ip_pin',
      'spouse_first_name', 'spouse_middle_initial', 'spouse_last_name', 'spouse_ssn', 'spouse_dob', 'spouse_occupation',
      'address_line1', 'address_line2', 'address_city', 'address_state', 'address_zip',
      'taxpayer_signature_pin', 'bank_routing_number', 'bank_account_number', 'bank_account_type',
    ];
    for (const k of textKeys) {
      const v = (fd.get(k) || '').toString().trim();
      if (v) payload[k] = v;
      else delete payload[k];
    }

    const priorAgi = fd.get('taxpayer_prior_year_agi');
    if (priorAgi !== null && priorAgi !== '') payload.taxpayer_prior_year_agi = Number(priorAgi);
    else delete payload.taxpayer_prior_year_agi;

    const boolKeys = [
      'taxpayer_age_65_or_older', 'taxpayer_blind', 'taxpayer_can_be_claimed_as_dependent',
      'spouse_age_65_or_older', 'spouse_blind', 'mfs_spouse_itemizing',
      'digital_assets', 'main_home_in_us_over_half_year', 'presidential_campaign_fund_taxpayer', 'extension_filed',
    ];
    for (const k of boolKeys) {
      payload[k] = formEl.querySelector(`[name="${k}"]`)?.checked ?? false;
    }

    if (payload.filing_status !== 'mfj' && payload.filing_status !== 'mfs') {
      for (const sk of [
        'spouse_first_name', 'spouse_middle_initial', 'spouse_last_name', 'spouse_ssn',
        'spouse_dob', 'spouse_occupation', 'spouse_age_65_or_older', 'spouse_blind', 'mfs_spouse_itemizing',
      ]) {
        delete payload[sk];
      }
    }

    if (dependents.length > 0) {
      payload.dependents = dependents.map((d) => {
        const clean = { ...d };
        if (!clean.ssn) delete clean.ssn;
        return clean;
      });
    } else {
      delete payload.dependents;
    }

    const id = state.activeReturnId;
    const currentGeneral = state.activeReturn.forms.find((f) => f.nodeType === 'general');
    const result = currentGeneral
      ? await api(`/api/returns/${encodeURIComponent(id)}/forms/${encodeURIComponent(currentGeneral.id)}`, {
          method: 'PUT',
          body: JSON.stringify({ data: payload }),
        })
      : await api(`/api/returns/${encodeURIComponent(id)}/forms`, {
          method: 'POST',
          body: JSON.stringify({ nodeType: 'general', data: payload }),
        });
    state.activeReturn = result;
    renderWorkspaceChrome();
    renderProfileStep(main);
    showToast('Profile saved and 1040 recalculated', 'success');
  };

  document.getElementById('profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await saveProfile();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('nextToIncomeBtn').addEventListener('click', async () => {
    try {
      await saveProfile();
      setStep('income');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// --- Step 2: Income ---
function renderIncomeStep(main) {
  const incomeForms = state.activeReturn.forms.filter((f) => INCOME_TYPES.has(f.nodeType));

  main.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <div>
          <h2>Step 2: Income &amp; Tax Statements</h2>
          <p>Add W-2s, 1099s, Social Security, and Schedule C business income. Each save immediately recalculates Form 1040.</p>
        </div>
        <button class="btn btn-secondary btn-sm" id="incomeToDedBtn" type="button">Continue to Deductions →</button>
      </div>

      <div class="subsection-title" style="margin-top:0">Your Income Forms (${incomeForms.length})</div>
      <div id="incomeEntriesList" class="entries-list">
        ${renderEntryCardsHtml(incomeForms, 'No income forms added yet. Pick a form below to add one.')}
      </div>

      <div class="subsection-title">Add Income Form</div>
      <div class="catalog-grid">
        ${INCOME_CATALOG.map(
          (c) => `
          <button class="catalog-card" type="button" data-add-node="${c.nodeType}">
            <div class="catalog-card-top">
              <strong>${c.title}</strong>
              <span class="badge badge-blue">${c.badge}</span>
            </div>
            <p>${c.desc}</p>
          </button>`
        ).join('')}
      </div>
    </div>
  `;

  document.getElementById('incomeToDedBtn').addEventListener('click', () => setStep('deductions'));
  bindCatalogAndEntryActions(main);
}

// --- Step 3: Deductions, Credits & All Forms ---
function renderDeductionsStep(main) {
  const otherForms = state.activeReturn.forms.filter(
    (f) => f.nodeType !== 'general' && !INCOME_TYPES.has(f.nodeType)
  );
  const lines = state.activeReturn.computation?.lines || {};
  const stdDed = lines.line12a_standard_deduction ?? 0;
  const usedDed = lines.line12c_deduction_total ?? stdDed;

  const allNodes = Array.from(
    new Set([
      ...(state.catalog?.startInputs || []),
      ...(state.catalog?.keyedInputs || []),
    ])
  )
    .filter((n) => n !== 'general' && n !== 'start')
    .sort();

  const q = state.nodeSearchQuery.trim().toLowerCase();
  const filteredNodes = q ? allNodes.filter((n) => n.toLowerCase().includes(q)) : allNodes.slice(0, 36);

  main.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <div>
          <h2>Step 3: Deductions, Credits &amp; Schedules</h2>
          <p>Standard deduction is currently <strong>${fmtMoney(stdDed)}</strong> (Applied deduction: <strong>${fmtMoney(usedDed)}</strong>).</p>
        </div>
        <button class="btn btn-secondary btn-sm" id="dedToSummaryBtn" type="button">Review Form 1040 →</button>
      </div>

      <div class="subsection-title" style="margin-top:0">Deduction &amp; Credit Forms in Return (${otherForms.length})</div>
      <div class="entries-list">
        ${renderEntryCardsHtml(otherForms, 'No deduction, credit, or supplemental forms added yet.')}
      </div>

      <div class="subsection-title">Common Deductions &amp; Credits</div>
      <div class="catalog-grid">
        ${DEDUCTION_CATALOG.map(
          (c) => `
          <button class="catalog-card" type="button" data-add-node="${c.nodeType}">
            <div class="catalog-card-top">
              <strong>${c.title}</strong>
              <span class="badge badge-blue">${c.badge}</span>
            </div>
            <p>${c.desc}</p>
          </button>`
        ).join('')}
      </div>

      <div class="subsection-title">All OpenTax Forms &amp; Schedules (${allNodes.length} available)</div>
      <div class="search-bar">
        <input type="text" id="nodeCatalogSearch" value="${escapeHtml(state.nodeSearchQuery)}" placeholder="Search any IRS form or node (e.g. schedule_e, k1, form5695, f8880)…" />
      </div>
      <div class="catalog-grid">
        ${filteredNodes
          .map(
            (n) => `
          <button class="catalog-card" type="button" data-add-node="${escapeHtml(n)}">
            <div class="catalog-card-top">
              <strong>${escapeHtml(n)}</strong>
              <span class="badge">Schema</span>
            </div>
            <p>Add ${escapeHtml(n)} input</p>
          </button>`
          )
          .join('')}
      </div>
    </div>
  `;

  document.getElementById('dedToSummaryBtn').addEventListener('click', () => setStep('summary'));
  const searchInput = document.getElementById('nodeCatalogSearch');
  searchInput.addEventListener('input', () => {
    state.nodeSearchQuery = searchInput.value;
    renderDeductionsStep(main);
    const nextInput = document.getElementById('nodeCatalogSearch');
    nextInput.focus();
    nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
  });

  bindCatalogAndEntryActions(main);
}

function renderEntryCardsHtml(entries, emptyMsg) {
  if (entries.length === 0) {
    return `<div class="empty-state">${escapeHtml(emptyMsg)}</div>`;
  }
  return entries
    .map((entry) => {
      const def = CURATED_FORMS[entry.nodeType];
      const summaryText = def ? def.summary(entry.fields || {}) : summarizeGenericFields(entry.fields || {});
      return `
        <div class="entry-card">
          <div class="entry-card-info">
            <div class="entry-card-title">
              <span class="badge badge-blue">${escapeHtml(entry.nodeType)}</span>
              <span>${escapeHtml(entry.id)}</span>
            </div>
            <div class="entry-card-meta">${escapeHtml(summaryText)}</div>
          </div>
          <div class="entry-card-actions">
            <button class="btn btn-secondary btn-sm" type="button" data-edit-entry="${escapeHtml(entry.id)}">Edit</button>
            <button class="btn btn-danger btn-sm" type="button" data-delete-entry="${escapeHtml(entry.id)}">Delete</button>
          </div>
        </div>
      `;
    })
    .join('');
}

function summarizeGenericFields(fields) {
  const keys = Object.keys(fields).slice(0, 4);
  if (keys.length === 0) return 'Empty form entry';
  return keys.map((k) => `${k}: ${typeof fields[k] === 'object' ? '[object]' : fields[k]}`).join(' · ');
}

function bindCatalogAndEntryActions(container) {
  container.querySelectorAll('[data-add-node]').forEach((btn) => {
    btn.addEventListener('click', () => openAddFormModal(btn.dataset.addNode));
  });
  container.querySelectorAll('[data-edit-entry]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const entry = state.activeReturn.forms.find((f) => f.id === btn.dataset.editEntry);
      if (entry) openEditFormModal(entry);
    });
  });
  container.querySelectorAll('[data-delete-entry]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const entryId = btn.dataset.deleteEntry;
      if (!confirm(`Delete ${entryId}?`)) return;
      try {
        const res = await api(
          `/api/returns/${encodeURIComponent(state.activeReturnId)}/forms/${encodeURIComponent(entryId)}`,
          { method: 'DELETE' }
        );
        state.activeReturn = res;
        renderWorkspaceChrome();
        renderWorkspaceStep();
        showToast(`Deleted ${entryId}`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

// --- Step 4: Form 1040 Line-by-Line Review ---
function renderSummaryStep(main) {
  const comp = state.activeReturn.computation || {};
  const lines = comp.lines || {};
  const forms = comp.forms || [];
  const carryforwards = comp.carryforwards || {};

  const lineGroups = [
    {
      title: 'Income',
      rows: [
        ['line1a_wages', 'Line 1a — Total amount from Form(s) W-2, box 1'],
        ['line1z_total_wages', 'Line 1z — Total wages, salaries, tips'],
        ['line2a_tax_exempt_interest', 'Line 2a — Tax-exempt interest'],
        ['line2b_taxable_interest', 'Line 2b — Taxable interest'],
        ['line3a_qualified_dividends', 'Line 3a — Qualified dividends'],
        ['line3b_ordinary_dividends', 'Line 3b — Ordinary dividends'],
        ['line4b_ira_taxable', 'Line 4b — IRA distributions (taxable)'],
        ['line5b_pensions_taxable', 'Line 5b — Pensions and annuities (taxable)'],
        ['line6b_social_security_taxable', 'Line 6b — Social security benefits (taxable)'],
        ['line7_capital_gain_or_loss', 'Line 7 — Capital gain or (loss)'],
        ['line8_additional_income', 'Line 8 — Additional income from Schedule 1, line 10'],
        ['line9_total_income', 'Line 9 — Total income'],
      ],
    },
    {
      title: 'Adjusted Gross Income & Deductions',
      rows: [
        ['line10_adjustments', 'Line 10 — Adjustments to income from Schedule 1, line 26'],
        ['line11_agi', 'Line 11 — Adjusted Gross Income (AGI)'],
        ['line12a_standard_deduction', 'Line 12a — Standard deduction'],
        ['line12b_itemized_deduction', 'Line 12b — Itemized deductions (Schedule A)'],
        ['line12c_deduction_total', 'Line 12c — Standard or itemized deduction applied'],
        ['line13a_qbi_deduction', 'Line 13a — Qualified business income deduction'],
        ['line14_deductions_qbi_total', 'Line 14 — Total deductions'],
        ['line15_taxable_income', 'Line 15 — Taxable income'],
      ],
    },
    {
      title: 'Tax, Credits & Payments',
      rows: [
        ['line16_income_tax', 'Line 16 — Tax'],
        ['line17_schedule2_part1', 'Line 17 — Amount from Schedule 2, line 3'],
        ['line18_total_tax_before_credits', 'Line 18 — Total tax before credits'],
        ['line19_child_tax_credit', 'Line 19 — Child tax credit or credit for other dependents'],
        ['line20_schedule3_part1', 'Line 20 — Amount from Schedule 3, line 8'],
        ['line21_credits_total', 'Line 21 — Total credits'],
        ['line22_tax_after_credits', 'Line 22 — Tax after credits'],
        ['line23_other_taxes', 'Line 23 — Other taxes from Schedule 2, line 21'],
        ['line24_total_tax', 'Line 24 — Total tax'],
        ['line25a_w2_withheld', 'Line 25a — Federal income tax withheld from Form(s) W-2'],
        ['line25b_1099_withheld', 'Line 25b — Federal income tax withheld from Form(s) 1099'],
        ['line25d_total_withholding', 'Line 25d — Total withholding'],
        ['line26_estimated_payments', 'Line 26 — Estimated tax payments & prior year applied'],
        ['line27_eic', 'Line 27 — Earned income credit (EIC)'],
        ['line28_additional_child_tax_credit', 'Line 28 — Additional child tax credit'],
        ['line29_american_opportunity_credit', 'Line 29 — American opportunity credit'],
        ['line31_schedule3_part2', 'Line 31 — Amount from Schedule 3, line 15'],
        ['line32_refundable_credits_total', 'Line 32 — Total other payments and refundable credits'],
        ['line33_total_payments', 'Line 33 — Total payments'],
      ],
    },
    {
      title: 'Refund or Amount You Owe',
      rows: [
        ['line34_overpayment', 'Line 34 — Amount overpaid'],
        ['line35a_refund', 'Line 35a — Amount refunded to you'],
        ['line37_amount_owed', 'Line 37 — Amount you owe'],
        ['line38_estimated_tax_penalty', 'Line 38 — Estimated tax penalty'],
      ],
    },
  ];

  const shownKeys = new Set(lineGroups.flatMap((g) => g.rows.map((r) => r[0])));
  const extraLines = Object.entries(lines).filter(([k, v]) => !shownKeys.has(k) && typeof v === 'number');

  main.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <div>
          <h2>Step 4: Form 1040 Line-by-Line Review</h2>
          <p>Computed directly by <code>opentax return get</code>. Showing active IRS Form 1040 lines and computed schedules.</p>
        </div>
        <button class="btn btn-primary btn-sm" id="summaryToExportBtn" type="button">Proceed to Validate &amp; Export →</button>
      </div>

      ${comp.error ? `<div class="modal-error" style="margin-bottom:16px">${escapeHtml(comp.error)}</div>` : ''}

      <table class="lines-table">
        <thead>
          <tr><th>Form 1040 Line</th><th>Field Key</th><th style="text-align:right">Amount</th></tr>
        </thead>
        <tbody>
          ${lineGroups
            .map(
              (grp) => `
            <tr class="lines-group-row"><td colspan="3">${escapeHtml(grp.title)}</td></tr>
            ${grp.rows
              .filter(([key]) => lines[key] !== undefined)
              .map(
                ([key, label]) => `
              <tr>
                <td>${escapeHtml(label)}</td>
                <td><code>${escapeHtml(key)}</code></td>
                <td class="num">${fmtMoney(lines[key])}</td>
              </tr>`
              )
              .join('')}`
            )
            .join('')}
          ${
            extraLines.length > 0
              ? `<tr class="lines-group-row"><td colspan="3">Additional Computed Lines</td></tr>` +
                extraLines
                  .map(
                    ([k, v]) => `
                  <tr>
                    <td>${escapeHtml(k)}</td>
                    <td><code>${escapeHtml(k)}</code></td>
                    <td class="num">${fmtMoney(v)}</td>
                  </tr>`
                  )
                  .join('')
              : ''
          }
        </tbody>
      </table>

      <div class="subsection-title">Computed Nodes / Schedules (${forms.length})</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">
        ${forms.map((f) => `<span class="badge badge-blue">${escapeHtml(f)}</span>`).join('')}
      </div>

      ${
        Object.keys(carryforwards).length > 0
          ? `<div class="subsection-title">Carryforwards</div>
             <pre style="background:var(--surface-subtle);padding:12px;border-radius:8px;border:1px solid var(--border);font-size:12px;overflow:auto">${escapeHtml(JSON.stringify(carryforwards, null, 2))}</pre>`
          : ''
      }
    </div>
  `;

  document.getElementById('summaryToExportBtn').addEventListener('click', () => setStep('export'));
}

// --- Step 5: Validate, Attach & Export ---
function renderExportStep(main) {
  const val = state.validationResult;
  const attachments = state.activeReturn.attachments || [];

  main.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <div>
          <h2>Step 5: Validate MeF Rules &amp; Export</h2>
          <p>Run IRS Modernized e-File (MeF) validation rules, attach supporting PDFs, and export filled Form 1040 PDFs or MeF XML.</p>
        </div>
        <button class="btn btn-primary" id="runValidateBtn" type="button">Run MeF Validation</button>
      </div>

      <div id="validationResultBox">
        ${
          val
            ? renderValidationHtml(val)
            : '<div class="empty-state">Click <strong>Run MeF Validation</strong> to verify IRS MeF business rules for this return.</div>'
        }
      </div>

      <div class="subsection-title">Export Form 1040 &amp; E-File Packages</div>
      <div style="margin-bottom:12px">
        <label class="checkbox-row" style="max-width:460px">
          <input type="checkbox" id="exportForceChk" checked />
          <span>Override reject-level rules with <code>--force</code> (useful for draft previews)</span>
        </label>
      </div>

      <div class="export-grid">
        <div class="export-card">
          <h4>Draft Form 1040 PDF</h4>
          <p>Generates a watermarked draft IRS Form 1040 PDF you can preview right in the browser.</p>
          <button class="btn btn-primary btn-sm" id="exportDraftPdfBtn" type="button">Preview &amp; Download Draft PDF</button>
        </div>
        <div class="export-card">
          <h4>Final Form 1040 PDF</h4>
          <p>Generates a clean filled IRS Form 1040 PDF ready for printing or recordkeeping.</p>
          <button class="btn btn-secondary btn-sm" id="exportFinalPdfBtn" type="button">Generate Final PDF</button>
        </div>
        <div class="export-card">
          <h4>MeF XML Export</h4>
          <p>Exports IRS Modernized e-File (MeF) XML payload for electronic filing inspection.</p>
          <button class="btn btn-secondary btn-sm" id="exportMefXmlBtn" type="button">Export MeF XML</button>
        </div>
        <div class="export-card">
          <h4>MeF Submission ZIP</h4>
          <p>Packages MeF XML + PDF attachments into an IRS submission ZIP archive (enforces full filing checks).</p>
          <div class="form-grid" style="gap:8px">
            <input type="text" id="mefEfinInput" placeholder="EFIN (6 digits, optional)" />
            <input type="text" id="mefSoftIdInput" placeholder="Software ID (optional)" />
            <input type="text" id="mefSeqInput" placeholder="Sequence (7 chars, optional)" maxlength="7" />
          </div>
          <button class="btn btn-secondary btn-sm" id="exportMefZipBtn" type="button">Export Submission ZIP</button>
        </div>
      </div>

      <div id="exportErrorBox" class="modal-error hidden" style="margin-top:14px"></div>
      <div id="exportOutputBox" style="margin-top:16px">
        ${renderSessionExportsHtml()}
      </div>

      <div class="subsection-title">Attached Supporting PDFs (${attachments.length})</div>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px">
        <input type="file" id="attachFileInput" accept=".pdf,application/pdf" style="max-width:300px" />
        <input type="text" id="attachDescInput" placeholder="Attachment description (optional)" style="max-width:260px" />
        <button class="btn btn-secondary btn-sm" id="uploadAttachBtn" type="button">Attach PDF</button>
      </div>
      ${
        attachments.length > 0
          ? `<div style="display:flex;flex-wrap:wrap;gap:6px">${attachments.map((a) => `<span class="badge badge-blue">${escapeHtml(a)}</span>`).join('')}</div>`
          : '<div style="font-size:12px;color:var(--text-soft)">No PDFs attached to this return.</div>'
      }
    </div>
  `;

  document.getElementById('runValidateBtn').addEventListener('click', async () => {
    try {
      const result = await api(`/api/returns/${encodeURIComponent(state.activeReturnId)}/validate`, {
        method: 'POST',
      });
      state.validationResult = result;
      renderExportStep(main);
      showToast(result.canFile ? 'Validation passed!' : 'Validation completed with issues', result.canFile ? 'success' : 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  const bindExportPreviewButtons = () => {
    const outBox = document.getElementById('exportOutputBox');
    outBox.querySelectorAll('[data-preview-url]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openPdfPreview(btn.dataset.previewUrl, btn.dataset.previewTitle);
      });
    });
  };
  bindExportPreviewButtons();

  const doExport = async (type, draft, previewPdf = false) => {
    const errBox = document.getElementById('exportErrorBox');
    errBox.classList.add('hidden');
    const force = document.getElementById('exportForceChk').checked;
    const efin = document.getElementById('mefEfinInput')?.value.trim() || '';
    const softwareId = document.getElementById('mefSoftIdInput')?.value.trim() || '';
    const sequence = document.getElementById('mefSeqInput')?.value.trim() || '';
    try {
      const res = await api(`/api/returns/${encodeURIComponent(state.activeReturnId)}/export`, {
        method: 'POST',
        body: JSON.stringify({ type, draft, force, efin, softwareId, sequence }),
      });
      state.sessionExports = [res, ...state.sessionExports.filter((x) => x.filename !== res.filename)];
      document.getElementById('exportOutputBox').innerHTML = renderSessionExportsHtml();
      bindExportPreviewButtons();
      showToast(`Exported ${res.filename}`, 'success');
      if (previewPdf) {
        openPdfPreview(res.downloadUrl, res.filename);
      }
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
      showToast('Export blocked — see details below', 'error');
    }
  };

  document.getElementById('exportDraftPdfBtn').addEventListener('click', () => doExport('pdf', true, true));
  document.getElementById('exportFinalPdfBtn').addEventListener('click', () => doExport('pdf', false, true));
  document.getElementById('exportMefXmlBtn').addEventListener('click', () => doExport('mef', false, false));
  document.getElementById('exportMefZipBtn').addEventListener('click', () => doExport('mef-submission', false, false));

  document.getElementById('uploadAttachBtn').addEventListener('click', async () => {
    const fileInput = document.getElementById('attachFileInput');
    const file = fileInput.files?.[0];
    if (!file) {
      showToast('Select a PDF file first', 'error');
      return;
    }
    const desc = document.getElementById('attachDescInput').value.trim();
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        resolve(res.includes(',') ? res.split(',')[1] : res);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    try {
      const updated = await api(`/api/returns/${encodeURIComponent(state.activeReturnId)}/attach`, {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, contentBase64: base64, description: desc }),
      });
      state.activeReturn = updated;
      state.sessionExports = updated.exports || state.sessionExports;
      renderExportStep(main);
      showToast(`Attached ${file.name}`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

function renderValidationHtml(val) {
  const s = val.summary || {};
  const entries = val.entries || [];
  return `
    <div class="validation-summary-bar">
      <span class="badge ${val.canFile ? 'badge-green' : 'badge-red'}">${val.canFile ? 'READY TO FILE' : 'CANNOT FILE YET'}</span>
      <span class="badge">Total: ${s.total ?? entries.length}</span>
      <span class="badge badge-green">Passed: ${s.passed ?? 0}</span>
      <span class="badge badge-red">Rejected: ${s.rejected ?? 0}</span>
      <span class="badge badge-amber">Alerts: ${s.alerts ?? 0}</span>
    </div>
    ${entries
      .map(
        (e) => `
      <div class="validation-entry ${escapeHtml(e.severity || '')}">
        <strong>[${escapeHtml(e.ruleNumber || e.category || 'RULE')}]</strong>
        <span class="badge">${escapeHtml(e.formRef || 'Return')}</span>
        <div style="margin-top:4px">${escapeHtml(e.message)}</div>
      </div>`
      )
      .join('')}
  `;
}

function renderSessionExportsHtml() {
  if (state.sessionExports.length === 0) return '';
  return `
    <div class="entries-list">
      ${state.sessionExports
        .map(
          (ex) => `
        <div class="entry-card">
          <div class="entry-card-info">
            <div class="entry-card-title">
              <span class="badge badge-green">${escapeHtml(ex.type.toUpperCase())}</span>
              <span>${escapeHtml(ex.filename)}</span>
            </div>
            <div class="entry-card-meta">${Math.round(ex.size / 1024)} KB</div>
          </div>
          <div class="entry-card-actions">
            ${ex.type === 'pdf' ? `<button class="btn btn-secondary btn-sm" type="button" data-preview-url="${escapeHtml(ex.downloadUrl)}" data-preview-title="${escapeHtml(ex.filename)}">Preview</button>` : ''}
            <a class="btn btn-primary btn-sm" href="${escapeHtml(ex.downloadUrl)}?download=1" download="${escapeHtml(ex.filename)}">Download</a>
          </div>
        </div>`
        )
        .join('')}
    </div>
  `;
}

window.__previewPdf = openPdfPreview;
function openPdfPreview(url, title) {
  document.getElementById('pdfModalTitle').textContent = title;
  document.getElementById('pdfDownloadLink').href = `${url}?download=1`;
  document.getElementById('pdfDownloadLink').download = title;
  document.getElementById('pdfPreviewFrame').src = url;
  document.getElementById('pdfModalBackdrop').classList.remove('hidden');
}

// --- Universal Form Modal ---
async function openAddFormModal(nodeType) {
  const year = state.activeReturn?.meta?.year || 2025;
  try {
    const schema = await fetchNodeSchema(nodeType, year);
    if (!schema.repeatable) {
      const existing = state.activeReturn?.forms?.find((f) => f.nodeType === nodeType);
      if (existing) {
        showToast(`${nodeType} already exists — opening for editing`, 'info');
        openModal({
          mode: 'edit',
          nodeType: existing.nodeType,
          entryId: existing.id,
          schema,
          data: structuredClone(existing.fields || {}),
        });
        return;
      }
    }
    const seed = {};
    // Seed sensible defaults from templateData if not placeholder strings
    for (const [k, v] of Object.entries(schema.templateData || {})) {
      if (typeof v === 'string' && v.startsWith('<') && v.endsWith('>')) continue;
      seed[k] = v;
    }
    openModal({ mode: 'add', nodeType, entryId: null, schema, data: seed });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function openEditFormModal(entry) {
  const year = state.activeReturn?.meta?.year || 2025;
  try {
    const schema = await fetchNodeSchema(entry.nodeType, year);
    openModal({
      mode: 'edit',
      nodeType: entry.nodeType,
      entryId: entry.id,
      schema,
      data: structuredClone(entry.fields || {}),
    });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openModal({ mode, nodeType, entryId, schema, data }) {
  modalState.mode = mode;
  modalState.nodeType = nodeType;
  modalState.entryId = entryId;
  modalState.schema = schema;
  modalState.draftData = data;

  const curated = CURATED_FORMS[nodeType];
  modalState.activeTab = curated ? 'guided' : 'all';

  document.getElementById('modalTitle').textContent =
    (mode === 'add' ? 'Add ' : 'Edit ') + (curated ? curated.title : nodeType);
  document.getElementById('modalSubtitle').textContent = curated
    ? curated.subtitle
    : `Schema-driven form for OpenTax node "${nodeType}"`;

  const guidedTabBtn = document.querySelector('#modalTabs [data-tab="guided"]');
  guidedTabBtn.classList.toggle('hidden', !curated);

  document.getElementById('modalError').classList.add('hidden');
  document.getElementById('formModalBackdrop').classList.remove('hidden');
  switchModalTab(modalState.activeTab, false);
}

function closeFormModal() {
  document.getElementById('formModalBackdrop').classList.add('hidden');
}

function switchModalTab(tab, syncFirst = true) {
  if (syncFirst) {
    try {
      syncDraftFromCurrentModalTab();
      document.getElementById('modalError').classList.add('hidden');
    } catch (err) {
      document.getElementById('modalError').textContent = err.message;
      document.getElementById('modalError').classList.remove('hidden');
      return;
    }
  }
  modalState.activeTab = tab;
  document.querySelectorAll('#modalTabs .tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  renderModalBody();
}

function renderModalBody() {
  const body = document.getElementById('modalBody');
  const { nodeType, schema, draftData, activeTab } = modalState;

  if (activeTab === 'json') {
    body.innerHTML = `
      <p style="margin-top:0;font-size:12px;color:var(--text-muted)">
        Edit the exact JSON payload passed to <code>opentax form ${modalState.mode} --node_type ${escapeHtml(nodeType)}</code>.
      </p>
      <textarea id="modalJsonTextarea" class="json-editor">${escapeHtml(JSON.stringify(draftData, null, 2))}</textarea>
    `;
    return;
  }

  if (activeTab === 'guided' && CURATED_FORMS[nodeType]) {
    const def = CURATED_FORMS[nodeType];
    body.innerHTML = def.groups
      .map(
        (grp) => `
      <div class="subsection-title" style="margin-top:6px">${escapeHtml(grp.title)}</div>
      <div class="form-grid">
        ${grp.fields.map((f) => renderFieldControl(f, draftData[f.key])).join('')}
      </div>`
      )
      .join('');

    if (nodeType === 'w2') {
      body.innerHTML += renderW2Box12And14Editors(draftData);
      bindW2ArrayEvents(body, draftData);
    }
    return;
  }

  // 'all' tab: Schema-Driven Dynamic Form
  const fields = schema?.fields || [];
  if (fields.length === 0) {
    body.innerHTML = `
      <div class="empty-state">
        No flat schema fields detected for <code>${escapeHtml(nodeType)}</code>. Use the <strong>Raw JSON</strong> tab.
      </div>`;
    return;
  }

  const scalarFields = fields.filter((f) => !f.type.startsWith('array') && f.type !== 'object' && f.type !== 'discriminatedunion');
  const complexFields = fields.filter((f) => f.type.startsWith('array') || f.type === 'object' || f.type === 'discriminatedunion');

  body.innerHTML = `
    <div class="form-grid">
      ${scalarFields
        .map((f) => {
          const val =
            draftData[f.name] !== undefined
              ? draftData[f.name]
              : f.type === 'literal'
              ? f.literalValue
              : undefined;
          return renderFieldControl(
            {
              key: f.name,
              label: `${f.name}${f.required ? ' *' : ''}`,
              type: f.enumValues
                ? 'select'
                : f.type === 'number'
                ? 'number'
                : f.type === 'boolean' || f.type === 'true'
                ? 'boolean'
                : 'text',
              options: f.enumValues || undefined,
              help: f.description,
            },
            val
          );
        })
        .join('')}
    </div>
    ${
      complexFields.length > 0
        ? `<div class="subsection-title">Nested Objects &amp; Arrays (JSON)</div>
           <div class="form-grid">
             ${complexFields
               .map(
                 (f) => `
               <label class="field field-full">
                 <span>${escapeHtml(f.name)} <small>(${escapeHtml(f.type)})</small></span>
                 ${f.description ? `<small>${escapeHtml(f.description)}</small>` : ''}
                 <textarea rows="3" data-json-field="${escapeHtml(f.name)}" placeholder="Optional JSON">${draftData[f.name] !== undefined ? escapeHtml(JSON.stringify(draftData[f.name], null, 2)) : ''}</textarea>
               </label>`
               )
               .join('')}
           </div>`
        : ''
    }
  `;
}

function renderFieldControl(f, value) {
  if (f.type === 'boolean') {
    return `
      <label class="checkbox-row" style="align-self:end">
        <input type="checkbox" data-field-key="${escapeHtml(f.key)}" data-field-type="boolean" ${value ? 'checked' : ''} />
        <span>${escapeHtml(f.label)}</span>
      </label>
    `;
  }
  if (f.type === 'select') {
    const opts = (f.options || []).map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
    return `
      <label class="field">
        <span>${escapeHtml(f.label)}</span>
        <select data-field-key="${escapeHtml(f.key)}" data-field-type="select">
          <option value="">— Select —</option>
          ${opts.map((o) => `<option value="${escapeHtml(o.value)}" ${String(value ?? '') === String(o.value) ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
        </select>
        ${f.help ? `<small>${escapeHtml(f.help)}</small>` : ''}
      </label>
    `;
  }
  const inputType = f.type === 'number' ? 'number' : 'text';
  const stepAttr = f.type === 'number' ? 'step="any"' : '';
  return `
    <label class="field">
      <span>${escapeHtml(f.label)}</span>
      <input type="${inputType}" ${stepAttr} data-field-key="${escapeHtml(f.key)}" data-field-type="${inputType}" value="${escapeHtml(value ?? '')}" placeholder="${escapeHtml(f.placeholder || '')}" />
      ${f.help ? `<small>${escapeHtml(f.help)}</small>` : ''}
    </label>
  `;
}

function renderW2Box12And14Editors(draftData) {
  const b12 = Array.isArray(draftData.box12_entries) ? draftData.box12_entries : [];
  const b14 = Array.isArray(draftData.box14_entries) ? draftData.box14_entries : [];
  return `
    <div class="subsection-title">
      <span>Box 12 Coded Entries (401k Code D, HSA Code W, Health Cost DD, etc.)</span>
      <button type="button" class="btn btn-secondary btn-sm" id="addBox12Btn">+ Add Box 12</button>
    </div>
    <div class="array-box" id="box12Container">
      ${
        b12.length === 0
          ? '<div style="font-size:12px;color:var(--text-soft)">No Box 12 entries.</div>'
          : b12
              .map(
                (item, i) => `
            <div class="array-item-row" data-b12-idx="${i}">
              <input type="text" placeholder="Code (e.g. D, DD, W)" data-b12-key="code" value="${escapeHtml(item.code || '')}" style="max-width:130px" />
              <input type="number" step="any" placeholder="Amount" data-b12-key="amount" value="${item.amount ?? ''}" />
              <button type="button" class="btn btn-danger btn-sm" data-b12-del="${i}">Remove</button>
            </div>`
              )
              .join('')
      }
    </div>
    <div class="subsection-title">
      <span>Box 14 Other (State SDI/PFML, Union Dues, etc.)</span>
      <button type="button" class="btn btn-secondary btn-sm" id="addBox14Btn">+ Add Box 14</button>
    </div>
    <div class="array-box" id="box14Container">
      ${
        b14.length === 0
          ? '<div style="font-size:12px;color:var(--text-soft)">No Box 14 entries.</div>'
          : b14
              .map(
                (item, i) => `
            <div class="array-item-row" data-b14-idx="${i}">
              <input type="text" placeholder="Description" data-b14-key="description" value="${escapeHtml(item.description || '')}" />
              <input type="number" step="any" placeholder="Amount" data-b14-key="amount" value="${item.amount ?? ''}" style="max-width:140px" />
              <label style="display:flex;align-items:center;gap:4px;font-size:12px;white-space:nowrap">
                <input type="checkbox" data-b14-key="is_state_sdi_pfml" ${item.is_state_sdi_pfml ? 'checked' : ''} /> SDI/PFML
              </label>
              <button type="button" class="btn btn-danger btn-sm" data-b14-del="${i}">Remove</button>
            </div>`
              )
              .join('')
      }
    </div>
  `;
}

function bindW2ArrayEvents(body, draftData) {
  if (!Array.isArray(draftData.box12_entries)) draftData.box12_entries = [];
  if (!Array.isArray(draftData.box14_entries)) draftData.box14_entries = [];

  body.querySelector('#addBox12Btn')?.addEventListener('click', () => {
    syncDraftFromCurrentModalTab();
    draftData.box12_entries.push({ code: 'D', amount: 0 });
    renderModalBody();
  });
  body.querySelector('#addBox14Btn')?.addEventListener('click', () => {
    syncDraftFromCurrentModalTab();
    draftData.box14_entries.push({ description: '', amount: 0, is_state_sdi_pfml: false });
    renderModalBody();
  });

  body.querySelectorAll('[data-b12-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncDraftFromCurrentModalTab();
      draftData.box12_entries.splice(Number(btn.dataset.b12Del), 1);
      renderModalBody();
    });
  });
  body.querySelectorAll('[data-b14-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncDraftFromCurrentModalTab();
      draftData.box14_entries.splice(Number(btn.dataset.b14Del), 1);
      renderModalBody();
    });
  });
}

function syncDraftFromCurrentModalTab() {
  const body = document.getElementById('modalBody');
  if (modalState.activeTab === 'json') {
    const raw = document.getElementById('modalJsonTextarea').value.trim();
    modalState.draftData = raw ? JSON.parse(raw) : {};
    return;
  }

  body.querySelectorAll('[data-field-key]').forEach((el) => {
    const k = el.dataset.fieldKey;
    const t = el.dataset.fieldType;
    if (t === 'boolean') {
      if (el.checked) modalState.draftData[k] = true;
      else if (k in modalState.draftData) modalState.draftData[k] = false;
    } else if (t === 'number') {
      if (el.value === '') delete modalState.draftData[k];
      else modalState.draftData[k] = Number(el.value);
    } else {
      const val = el.value.trim();
      if (val === '') delete modalState.draftData[k];
      else modalState.draftData[k] = val;
    }
  });

  body.querySelectorAll('[data-json-field]').forEach((ta) => {
    const k = ta.dataset.jsonField;
    const val = ta.value.trim();
    if (!val) {
      delete modalState.draftData[k];
    } else {
      try {
        modalState.draftData[k] = JSON.parse(val);
      } catch {
        throw new Error(`Invalid JSON in field "${k}"`);
      }
    }
  });

  // Sync W-2 Box 12 & 14 arrays if present
  const b12Rows = body.querySelectorAll('[data-b12-idx]');
  if (b12Rows.length > 0) {
    modalState.draftData.box12_entries = Array.from(b12Rows).map((row) => ({
      code: row.querySelector('[data-b12-key="code"]').value.trim(),
      amount: Number(row.querySelector('[data-b12-key="amount"]').value || 0),
    }));
  } else if (Array.isArray(modalState.draftData.box12_entries) && modalState.draftData.box12_entries.length === 0) {
    delete modalState.draftData.box12_entries;
  }

  const b14Rows = body.querySelectorAll('[data-b14-idx]');
  if (b14Rows.length > 0) {
    modalState.draftData.box14_entries = Array.from(b14Rows).map((row) => ({
      description: row.querySelector('[data-b14-key="description"]').value.trim(),
      amount: Number(row.querySelector('[data-b14-key="amount"]').value || 0),
      is_state_sdi_pfml: row.querySelector('[data-b14-key="is_state_sdi_pfml"]').checked,
    }));
  } else if (Array.isArray(modalState.draftData.box14_entries) && modalState.draftData.box14_entries.length === 0) {
    delete modalState.draftData.box14_entries;
  }
}

async function saveFormModal() {
  const errBox = document.getElementById('modalError');
  errBox.classList.add('hidden');
  try {
    syncDraftFromCurrentModalTab();
    const id = state.activeReturnId;
    const payload = modalState.draftData;
    const res =
      modalState.mode === 'add'
        ? await api(`/api/returns/${encodeURIComponent(id)}/forms`, {
            method: 'POST',
            body: JSON.stringify({ nodeType: modalState.nodeType, data: payload }),
          })
        : await api(`/api/returns/${encodeURIComponent(id)}/forms/${encodeURIComponent(modalState.entryId)}`, {
            method: 'PUT',
            body: JSON.stringify({ data: payload }),
          });
    state.activeReturn = res;
    closeFormModal();
    renderWorkspaceChrome();
    renderWorkspaceStep();
    showToast(`Saved ${modalState.nodeType} & recalculated 1040`, 'success');
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  }
}

init();
