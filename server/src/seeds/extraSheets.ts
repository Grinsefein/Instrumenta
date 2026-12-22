import * as Y from 'yjs';
import type { CellData, ConditionalRule, SheetChart, SheetMeta } from '../../../src/lib/types.ts';

function setCells(doc: Y.Doc, sheetId: string, cells: Record<string, CellData>) {
  const cellsMap = doc.getMap<Y.Map<CellData>>('cells');
  const map = new Y.Map<CellData>();
  for (const [k, v] of Object.entries(cells)) map.set(k, v);
  cellsMap.set(sheetId, map);
}

function hdr(value: string, align?: 'left' | 'center' | 'right', validation?: string[]): CellData {
  return { value, style: { bold: true, bg: '#EEF2F6', align, validation } };
}

function sheetMeta(
  id: string,
  name: string,
  color: string,
  colWidths: Record<number, number>,
  conditionalRules?: ConditionalRule[]
): SheetMeta {
  return {
    id,
    name,
    color,
    rowCount: 1000,
    colCount: 26,
    frozenRows: 1,
    frozenCols: 0,
    colWidths,
    rowHeights: {},
    conditionalRules,
  };
}

function buildRows(
  headers: CellData[],
  rows: CellData[][],
  summaryRows: Record<number, CellData[]> = {}
): Record<string, CellData> {
  const out: Record<string, CellData> = {};
  headers.forEach((h, c) => {
    out[`0:${c}`] = h;
  });
  rows.forEach((row, r) => {
    row.forEach((cell, c) => {
      out[`${r + 1}:${c}`] = cell;
    });
  });
  for (const [rowIdxStr, cells] of Object.entries(summaryRows)) {
    const r = Number(rowIdxStr);
    cells.forEach((cell, c) => {
      if (cell.value !== '') out[`${r}:${c}`] = cell;
    });
  }
  return out;
}

const cur = (value: string, bold = false, bg?: string, color?: string): CellData => ({
  value,
  style: { format: 'currency', align: 'right', bold, bg, color },
});
const pct = (value: string, bold = false, bg?: string): CellData => ({
  value,
  style: { format: 'percent', align: 'right', bold, bg },
});
const num = (value: string, bold = false, bg?: string): CellData => ({
  value,
  style: { format: 'number', align: 'right', bold, bg },
});
const intg = (value: string, bold = false, bg?: string): CellData => ({
  value,
  style: { format: 'integer', align: 'right', bold, bg },
});
const txt = (value: string, bold = false, bg?: string, validation?: string[]): CellData => ({
  value,
  style: { bold, bg, validation },
});

export function seedExtraSheetWorkbook(doc: Y.Doc, templateId: string): boolean {
  const sheetsArr = doc.getArray<SheetMeta>('sheets');
  const chartsArr = doc.getArray<SheetChart>('charts');

  switch (templateId) {
    case 'sheet-invoice': {
      sheetsArr.push([
        sheetMeta('s1', 'Invoice', '#0F9D58', { 0: 250, 1: 95, 2: 115, 3: 125, 4: 150 }),
        sheetMeta('s2', 'Payments', '#1A73E8', { 0: 120, 1: 150, 2: 125, 3: 125, 4: 180 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Item / Deliverable'), hdr('Qty', 'right'), hdr('Unit Rate', 'right'), hdr('Line Total', 'right'), hdr('Category')],
          [
            [txt('Discovery & Audit Blueprint'), intg('1'), cur('8500'), cur('=B2*C2'), txt('Consulting')],
            [txt('Workspace Architecture Setup'), intg('1'), cur('14000'), cur('=B3*C3'), txt('Implementation')],
            [txt('Custom Template Library (20×4)'), intg('4'), cur('1800'), cur('=B4*C4'), txt('Templates')],
            [txt('Team Onboarding Workshops'), intg('3'), cur('1200'), cur('=B5*C5'), txt('Enablement')],
            [txt('Post-Launch Support (Hours)'), intg('12'), cur('185'), cur('=B6*C6'), txt('Support')],
          ],
          {
            7: [txt('Subtotal', true, '#F8FAFC'), txt(''), txt(''), cur('=SUM(D2:D6)', true, '#F8FAFC')],
            8: [txt('Discount (5%)', false), txt(''), txt(''), cur('=-D8*0.05')],
            9: [txt('Sales Tax (8.5%)', false), txt(''), txt(''), cur('=(D8+D9)*0.085')],
            10: [txt('Payments Received', false), txt(''), txt(''), cur('=-SUM(Payments!C2:C4)')],
            11: [txt('Balance Due', true, '#ECFDF5'), txt(''), txt(''), cur('=D8+D9+D10+D11', true, '#ECFDF5', '#065F46')],
          }
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Date'), hdr('Reference'), hdr('Amount', 'right'), hdr('Method'), hdr('Notes')],
          [
            [txt('2026-11-15'), txt('DEP-1042'), cur('12000'), txt('Wire'), txt('50% kickoff deposit')],
            [txt('2026-12-05'), txt('PAY-1088'), cur('6500'), txt('ACH'), txt('Milestone 2 partial')],
            [txt(''), txt(''), cur('0'), txt(''), txt('Add next payment')],
          ]
        )
      );
      chartsArr.push([{ id: 'c_inv', title: 'Invoice Line Totals', type: 'bar', sheetId: 's1', labelRange: 'A2:A6', valueRange: 'D2:D6', color: '#0F9D58' }]);
      return true;
    }

    case 'sheet-expenses': {
      const catOpts = ['Travel', 'Lodging', 'Meals', 'Software', 'Events'];
      const statOpts = ['Pending', 'Approved', 'Reimbursed', 'Flagged'];
      sheetsArr.push([
        sheetMeta('s1', 'Expenses', '#0F9D58', { 0: 110, 1: 165, 2: 115, 3: 115, 4: 110, 5: 110 }, [
          { id: 'cr_flag', range: 'E2:E9', operator: 'eq', value: 'Flagged', bg: '#FEE2E2', color: '#991B1B' },
          { id: 'cr_ok', range: 'E2:E9', operator: 'eq', value: 'Reimbursed', bg: '#ECFDF5', color: '#065F46' },
        ]),
        sheetMeta('s2', 'ByCategory', '#1A73E8', { 0: 150, 1: 110, 2: 130 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Date'), hdr('Merchant / Description'), hdr('Category', 'left', catOpts), hdr('Amount', 'right'), hdr('Status', 'left', statOpts), hdr('Policy Check')],
          [
            [txt('2026-12-02'), txt('Delta Air Lines — NYC'), txt('Travel', false, undefined, catOpts), cur('482'), txt('Reimbursed', false, undefined, statOpts), txt('=IF(D2>600,"Review","OK")')],
            [txt('2026-12-03'), txt('Harbor Hotel (2 nights)'), txt('Lodging', false, undefined, catOpts), cur('560'), txt('Approved', false, undefined, statOpts), txt('=IF(D3>600,"Review","OK")')],
            [txt('2026-12-03'), txt('Team Dinner — Client'), txt('Meals', false, undefined, catOpts), cur('214'), txt('Approved', false, undefined, statOpts), txt('=IF(D4>200,"Review","OK")')],
            [txt('2026-12-06'), txt('Figma Annual Add-on'), txt('Software', false, undefined, catOpts), cur('144'), txt('Reimbursed', false, undefined, statOpts), txt('=IF(D5>300,"Review","OK")')],
            [txt('2026-12-10'), txt('Summit Booth Banner'), txt('Events', false, undefined, catOpts), cur('695'), txt('Flagged', false, undefined, statOpts), txt('=IF(D6>500,"Review","OK")')],
            [txt('2026-12-14'), txt('Amtrak Regional'), txt('Travel', false, undefined, catOpts), cur('128'), txt('Pending', false, undefined, statOpts), txt('=IF(D7>600,"Review","OK")')],
            [txt('2026-12-16'), txt('Cloud Test Sandbox'), txt('Software', false, undefined, catOpts), cur('92'), txt('Approved', false, undefined, statOpts), txt('=IF(D8>300,"Review","OK")')],
          ],
          { 9: [txt('Total Submitted', true, '#F8FAFC'), txt(''), txt(''), cur('=SUM(D2:D8)', true, '#F8FAFC'), txt(''), txt('')] }
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Category'), hdr('Count', 'right'), hdr('Total Spend', 'right')],
          catOpts.map((c, idx) => [txt(c), intg(`=COUNTIF(Expenses!C2:C8,"${c}")`), cur(`=SUMIF(Expenses!C2:C8,"${c}",Expenses!D2:D8)`),])
        )
      );
      chartsArr.push([
        { id: 'c_exp1', title: 'Spend by Category', type: 'bar', sheetId: 's2', labelRange: 'A2:A6', valueRange: 'C2:C6', color: '#0F9D58' },
        { id: 'c_exp2', title: 'Category Share', type: 'pie', sheetId: 's2', labelRange: 'A2:A6', valueRange: 'C2:C6', color: '#1A73E8' },
      ]);
      return true;
    }

    case 'sheet-cashflow': {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const rev = [142000, 149000, 158000, 166000, 174000, 185000, 194000, 206000, 219000, 232000, 246000, 262000];
      const cost = [188000, 191000, 194000, 198000, 202000, 205000, 209000, 212000, 215000, 218000, 222000, 226000];
      sheetsArr.push([
        sheetMeta('s1', 'CashFlow', '#137333', { 0: 95, 1: 120, 2: 120, 3: 120, 4: 125, 5: 130 }),
        sheetMeta('s2', 'Runway', '#0B57D0', { 0: 210, 1: 140 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Month'), hdr('Cash In', 'right'), hdr('Cash Out', 'right'), hdr('Net Flow', 'right'), hdr('Ending Cash', 'right')],
          months.map((m, i) => [
            txt(m),
            cur(String(rev[i])),
            cur(String(cost[i])),
            cur(`=B${i + 2}-C${i + 2}`),
            cur(i === 0 ? '=1250000+D2' : `=E${i + 1}+D${i + 2}`),
          ]),
          { 13: [txt('FY Total', true, '#F8FAFC'), cur('=SUM(B2:B13)', true, '#F8FAFC'), cur('=SUM(C2:C13)', true, '#F8FAFC'), cur('=SUM(D2:D13)', true, '#F8FAFC'), cur('=E13', true, '#ECFDF5')] }
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Liquidity Metric'), hdr('Value', 'right')],
          [
            [txt('Starting Cash'), cur('1250000')],
            [txt('Ending Cash (Dec)'), cur('=CashFlow!E13')],
            [txt('Avg Monthly Burn / Gain'), cur('=AVERAGE(CashFlow!D2:D13)')],
            [txt('Peak Monthly Revenue'), cur('=MAX(CashFlow!B2:B13)')],
            [txt('Lowest Cash Point'), cur('=MIN(CashFlow!E2:E13)')],
          ]
        )
      );
      chartsArr.push([
        { id: 'c_cf1', title: 'Ending Cash Balance', type: 'area', sheetId: 's1', labelRange: 'A2:A13', valueRange: 'E2:E13', color: '#137333' },
        { id: 'c_cf2', title: 'Monthly Cash In vs Out', type: 'line', sheetId: 's1', labelRange: 'A2:A13', valueRange: 'B2:B13', color: '#0B57D0' },
      ]);
      return true;
    }

    case 'sheet-saas-metrics': {
      sheetsArr.push([
        sheetMeta('s1', 'Metrics', '#0B57D0', { 0: 95, 1: 115, 2: 115, 3: 115, 4: 115, 5: 120, 6: 100 }),
        sheetMeta('s2', 'UnitEcon', '#0F9D58', { 0: 210, 1: 135 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Quarter'), hdr('Start MRR', 'right'), hdr('New MRR', 'right'), hdr('Expansion', 'right'), hdr('Churned', 'right'), hdr('End MRR', 'right'), hdr('Net Growth', 'right')],
          [
            [txt('Q3 25'), cur('198000'), cur('34000'), cur('14000'), cur('9000'), cur('=B2+C2+D2-E2'), pct('=(F2-B2)/B2')],
            [txt('Q4 25'), cur('=F2'), cur('39000'), cur('17000'), cur('10000'), cur('=B3+C3+D3-E3'), pct('=(F3-B3)/B3')],
            [txt('Q1 26'), cur('=F3'), cur('44000'), cur('19000'), cur('11000'), cur('=B4+C4+D4-E4'), pct('=(F4-B4)/B4')],
            [txt('Q2 26'), cur('=F4'), cur('51000'), cur('23000'), cur('11500'), cur('=B5+C5+D5-E5'), pct('=(F5-B5)/B5')],
            [txt('Q3 26'), cur('=F5'), cur('56000'), cur('27000'), cur('12000'), cur('=B6+C6+D6-E6'), pct('=(F6-B6)/B6')],
            [txt('Q4 26'), cur('=F6'), cur('62000'), cur('31000'), cur('12500'), cur('=B7+C7+D7-E7'), pct('=(F7-B7)/B7')],
          ]
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Unit Economic KPI'), hdr('Value', 'right')],
          [
            [txt('Current Ending ARR'), cur('=Metrics!F7*12', true)],
            [txt('Average ARPA / mo'), cur('1180')],
            [txt('Gross Margin'), pct('0.84')],
            [txt('Blended CAC'), cur('6400')],
            [txt('Customer LTV (est.)'), cur('=B3*B4/0.025')],
            [txt('LTV : CAC Ratio'), num('=ROUND(B6/B5,2)', true)],
          ]
        )
      );
      chartsArr.push([
        { id: 'c_saas1', title: 'Ending MRR Trend', type: 'bar', sheetId: 's1', labelRange: 'A2:A7', valueRange: 'F2:F7', color: '#0B57D0' },
        { id: 'c_saas2', title: 'New MRR Growth', type: 'line', sheetId: 's1', labelRange: 'A2:A7', valueRange: 'C2:C7', color: '#0F9D58' },
      ]);
      return true;
    }

    case 'sheet-cap-table': {
      sheetsArr.push([
        sheetMeta('s1', 'CapTable', '#137333', { 0: 190, 1: 120, 2: 125, 3: 115, 4: 135 }),
        sheetMeta('s2', 'Valuation', '#0B57D0', { 0: 200, 1: 145 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Stakeholder'), hdr('Class'), hdr('Shares', 'right'), hdr('Ownership', 'right'), hdr('Implied Value', 'right')],
          [
            [txt('Paul Rheinert'), txt('Common'), intg('3800000'), pct('=C2/$C$8'), cur('=C2*Valuation!$B$4')],
            [txt('Co-Founder B'), txt('Common'), intg('2200000'), pct('=C3/$C$8'), cur('=C3*Valuation!$B$4')],
            [txt('Seed Lead Fund'), txt('Preferred'), intg('1650000'), pct('=C4/$C$8'), cur('=C4*Valuation!$B$4')],
            [txt('Angel Syndicate'), txt('Preferred'), intg('650000'), pct('=C5/$C$8'), cur('=C5*Valuation!$B$4')],
            [txt('Employee Option Pool'), txt('Options'), intg('1700000'), pct('=C6/$C$8'), cur('=C6*Valuation!$B$4')],
          ],
          { 7: [txt('Total Fully Diluted', true, '#F8FAFC'), txt(''), intg('=SUM(C2:C6)', true, '#F8FAFC'), pct('=SUM(D2:D6)', true, '#F8FAFC'), cur('=SUM(E2:E6)', true, '#ECFDF5')] }
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Round Assumption'), hdr('Value', 'right')],
          [
            [txt('Target Post-Money Valuation'), cur('62000000')],
            [txt('Fully Diluted Shares'), intg('=CapTable!C8')],
            [txt('Implied Price / Share'), cur('=B2/B3', true)],
          ]
        )
      );
      chartsArr.push([{ id: 'c_cap', title: 'Ownership Breakdown', type: 'pie', sheetId: 's1', labelRange: 'A2:A6', valueRange: 'C2:C6', color: '#137333' }]);
      return true;
    }

    case 'sheet-inventory': {
      sheetsArr.push([
        sheetMeta('s1', 'Inventory', '#0F9D58', { 0: 95, 1: 185, 2: 110, 3: 90, 4: 95, 5: 100, 6: 120, 7: 115 }, [
          { id: 'cr_low', range: 'H2:H9', operator: 'eq', value: 'Reorder Now', bg: '#FEE2E2', color: '#991B1B' },
          { id: 'cr_inv_ok', range: 'H2:H9', operator: 'eq', value: 'In Stock', bg: '#ECFDF5', color: '#065F46' },
        ]),
        sheetMeta('s2', 'Summary', '#1A73E8', { 0: 150, 1: 125 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('SKU'), hdr('Item Name'), hdr('Category'), hdr('Qty', 'right'), hdr('Reorder At', 'right'), hdr('Unit Cost', 'right'), hdr('Stock Value', 'right'), hdr('Status')],
          [
            [txt('WD-101'), txt('Ergonomic Keyboard'), txt('Hardware'), intg('18'), intg('15'), cur('129'), cur('=D2*F2'), txt('=IF(D2<=E2,"Reorder Now","In Stock")')],
            [txt('WD-102'), txt('USB-C Docking Station'), txt('Hardware'), intg('7'), intg('12'), cur('189'), cur('=D3*F3'), txt('=IF(D3<=E3,"Reorder Now","In Stock")')],
            [txt('WD-201'), txt('Hardcover Dot Notebook'), txt('Swag'), intg('140'), intg('60'), cur('11'), cur('=D4*F4'), txt('=IF(D4<=E4,"Reorder Now","In Stock")')],
            [txt('WD-202'), txt('Insulated Camp Mug'), txt('Swag'), intg('34'), intg('40'), cur('16'), cur('=D5*F5'), txt('=IF(D5<=E5,"Reorder Now","In Stock")')],
            [txt('WD-301'), txt('Event Lanyard Pack (50)'), txt('Events'), intg('12'), intg('8'), cur('28'), cur('=D6*F6'), txt('=IF(D6<=E6,"Reorder Now","In Stock")')],
            [txt('WD-302'), txt('Retractable Roll-Up Banner'), txt('Events'), intg('3'), intg('5'), cur('145'), cur('=D7*F7'), txt('=IF(D7<=E7,"Reorder Now","In Stock")')],
          ],
          { 8: [txt('Total Inventory Value', true, '#F8FAFC'), txt(''), txt(''), intg('=SUM(D2:D7)', true), txt(''), txt(''), cur('=SUM(G2:G7)', true, '#ECFDF5'), txt('')] }
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Category'), hdr('Stock Value', 'right')],
          [
            [txt('Hardware'), cur('=SUMIF(Inventory!C2:C7,"Hardware",Inventory!G2:G7)')],
            [txt('Swag'), cur('=SUMIF(Inventory!C2:C7,"Swag",Inventory!G2:G7)')],
            [txt('Events'), cur('=SUMIF(Inventory!C2:C7,"Events",Inventory!G2:G7)')],
            [txt('Items Needing Reorder'), intg('=COUNTIF(Inventory!H2:H7,"Reorder Now")', true)],
          ]
        )
      );
      chartsArr.push([{ id: 'c_inv_cat', title: 'Stock Value by Category', type: 'bar', sheetId: 's2', labelRange: 'A2:A4', valueRange: 'B2:B4', color: '#0F9D58' }]);
      return true;
    }

    case 'sheet-okrs': {
      const statuses = ['On Track', 'At Risk', 'Behind', 'Achieved'];
      sheetsArr.push([
        sheetMeta('s1', 'OKRs', '#1A73E8', { 0: 115, 1: 230, 2: 95, 3: 95, 4: 95, 5: 100, 6: 110 }, [
          { id: 'cr_okr_ok', range: 'G2:G8', operator: 'eq', value: 'On Track', bg: '#ECFDF5', color: '#065F46' },
          { id: 'cr_okr_rk', range: 'G2:G8', operator: 'eq', value: 'At Risk', bg: '#FEF3C7', color: '#92400E' },
        ]),
        sheetMeta('s2', 'Teams', '#0F9D58', { 0: 135, 1: 120 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Team'), hdr('Key Result'), hdr('Base', 'right'), hdr('Current', 'right'), hdr('Target', 'right'), hdr('Progress', 'right'), hdr('Status', 'left', statuses)],
          [
            [txt('Engineering'), txt('Cold open latency < 250 ms'), num('348'), num('275'), num('250'), pct('=MIN(1,(C2-D2)/(C2-E2))'), txt('On Track', false, undefined, statuses)],
            [txt('Engineering'), txt('Sync uptime SLA (%)'), num('99.92'), num('99.98'), num('99.99'), pct('=MIN(1,(D3-C3)/(E3-C3))'), txt('On Track', false, undefined, statuses)],
            [txt('Product'), txt('Template-started files (%)'), num('31'), num('52'), num('60'), pct('=MIN(1,(D4-C4)/(E4-C4))'), txt('On Track', false, undefined, statuses)],
            [txt('Product'), txt('Mobile edit completion (%)'), num('48'), num('66'), num('80'), pct('=MIN(1,(D5-C5)/(E5-C5))'), txt('At Risk', false, undefined, statuses)],
            [txt('Growth'), txt('Linked Forms → Sheets (%)'), num('24'), num('41'), num('48'), pct('=MIN(1,(D6-C6)/(E6-C6))'), txt('On Track', false, undefined, statuses)],
            [txt('Growth'), txt('New enterprise pilots (#)'), num('0'), num('14'), num('20'), pct('=MIN(1,(D7-C7)/(E7-C7))'), txt('At Risk', false, undefined, statuses)],
          ],
          { 8: [txt('Overall Avg Progress', true, '#F8FAFC'), txt(''), txt(''), txt(''), txt(''), pct('=AVERAGE(F2:F7)', true, '#ECFDF5'), txt('')] }
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Team'), hdr('Avg Attainment', 'right')],
          ['Engineering', 'Product', 'Growth'].map((t) => [txt(t), pct(`=AVERAGEIF(OKRs!A2:A7,"${t}",OKRs!F2:F7)`)])
        )
      );
      chartsArr.push([{ id: 'c_okr', title: 'OKR Attainment by Team', type: 'bar', sheetId: 's2', labelRange: 'A2:A4', valueRange: 'B2:B4', color: '#1A73E8' }]);
      return true;
    }

    case 'sheet-headcount': {
      const stages = ['Planned', 'Sourcing', 'Interviewing', 'Offer', 'Hired'];
      sheetsArr.push([
        sheetMeta('s1', 'Hiring', '#0F9D58', { 0: 185, 1: 120, 2: 110, 3: 115, 4: 130, 5: 120 }),
        sheetMeta('s2', 'DeptRollup', '#1A73E8', { 0: 140, 1: 95, 2: 135 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Role Title'), hdr('Department'), hdr('Quarter'), hdr('Base Salary', 'right'), hdr('Loaded (1.22×)', 'right'), hdr('Stage', 'left', stages)],
          [
            [txt('Senior CRDT Engineer'), txt('Engineering'), txt('Q1'), cur('185000'), cur('=D2*1.22'), txt('Interviewing', false, undefined, stages)],
            [txt('Frontend Perf Engineer'), txt('Engineering'), txt('Q1'), cur('165000'), cur('=D3*1.22'), txt('Offer', false, undefined, stages)],
            [txt('Staff Product Designer'), txt('Design'), txt('Q2'), cur('172000'), cur('=D4*1.22'), txt('Sourcing', false, undefined, stages)],
            [txt('Security Engineer'), txt('Engineering'), txt('Q2'), cur('178000'), cur('=D5*1.22'), txt('Planned', false, undefined, stages)],
            [txt('Enterprise AE'), txt('Sales'), txt('Q1'), cur('145000'), cur('=D6*1.22'), txt('Hired', false, undefined, stages)],
            [txt('Solutions Architect'), txt('Sales'), txt('Q2'), cur('158000'), cur('=D7*1.22'), txt('Interviewing', false, undefined, stages)],
          ],
          { 8: [txt('Total Annual Plan', true, '#F8FAFC'), txt(''), txt(''), cur('=SUM(D2:D7)', true), cur('=SUM(E2:E7)', true, '#ECFDF5'), txt('')] }
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Department'), hdr('Roles', 'right'), hdr('Loaded Cost', 'right')],
          ['Engineering', 'Design', 'Sales'].map((d) => [txt(d), intg(`=COUNTIF(Hiring!B2:B7,"${d}")`), cur(`=SUMIF(Hiring!B2:B7,"${d}",Hiring!E2:E7)`)])
        )
      );
      chartsArr.push([{ id: 'c_hc', title: 'Loaded Payroll by Dept', type: 'bar', sheetId: 's2', labelRange: 'A2:A4', valueRange: 'C2:C4', color: '#0F9D58' }]);
      return true;
    }

    case 'sheet-content-cal': {
      const stages = ['Idea', 'Drafting', 'Review', 'Scheduled', 'Published'];
      sheetsArr.push([
        sheetMeta('s1', 'Calendar', '#C2591A', { 0: 110, 1: 230, 2: 115, 3: 115, 4: 115 }),
        sheetMeta('s2', 'Pipeline', '#0B57D0', { 0: 140, 1: 100 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Publish Date'), hdr('Title'), hdr('Channel'), hdr('Owner'), hdr('Status', 'left', stages)],
          [
            [txt('2027-01-05'), txt('Why Local-First CRDTs Win'), txt('Blog'), txt('Paul'), txt('Scheduled', false, undefined, stages)],
            [txt('2027-01-12'), txt('20 Ready-to-Use Sheet Formulas'), txt('Guide'), txt('Devon'), txt('Review', false, undefined, stages)],
            [txt('2027-01-19'), txt('Monthly Digest #19'), txt('Newsletter'), txt('Maya'), txt('Drafting', false, undefined, stages)],
            [txt('2027-01-26'), txt('Branching Quizzes Walkthrough'), txt('Webinar'), txt('Elena'), txt('Scheduled', false, undefined, stages)],
            [txt('2027-02-02'), txt('Northwind Architecture Case Study'), txt('Blog'), txt('Samira'), txt('Published', false, undefined, stages)],
            [txt('2027-02-09'), txt('Designing Accessible Toolbars'), txt('Blog'), txt('Maya'), txt('Idea', false, undefined, stages)],
          ]
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Stage'), hdr('Items', 'right')],
          stages.map((s) => [txt(s), intg(`=COUNTIF(Calendar!E2:E7,"${s}")`)])
        )
      );
      chartsArr.push([{ id: 'c_cc', title: 'Content Pipeline by Stage', type: 'bar', sheetId: 's2', labelRange: 'A2:A6', valueRange: 'B2:B6', color: '#C2591A' }]);
      return true;
    }

    case 'sheet-campaign': {
      sheetsArr.push([
        sheetMeta('s1', 'Campaigns', '#0B57D0', { 0: 190, 1: 110, 2: 95, 3: 105, 4: 120, 5: 95, 6: 95 }),
        sheetMeta('s2', 'Summary', '#0F9D58', { 0: 185, 1: 135 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Campaign'), hdr('Spend', 'right'), hdr('Leads', 'right'), hdr('CPL', 'right'), hdr('Pipeline ($)', 'right'), hdr('ROAS', 'right'), hdr('Conv. %', 'right')],
          [
            [txt('Paid Search — CRDT'), cur('14500'), intg('310'), cur('=B2/C2'), cur('168000'), num('=ROUND(E2/B2,1)'), pct('0.082')],
            [txt('LinkedIn — Ops Leads'), cur('18200'), intg('225'), cur('=B3/C3'), cur('214000'), num('=ROUND(E3/B3,1)'), pct('0.068')],
            [txt('Q4 Live Webinar'), cur('6800'), intg('480'), cur('=B4/C4'), cur('142000'), num('=ROUND(E4/B4,1)'), pct('0.115')],
            [txt('Partner Newsletter'), cur('4500'), intg('165'), cur('=B5/C5'), cur('64000'), num('=ROUND(E5/B5,1)'), pct('0.054')],
          ],
          { 6: [txt('Total / Blended', true, '#F8FAFC'), cur('=SUM(B2:B5)', true), intg('=SUM(C2:C5)', true), cur('=B7/C7', true), cur('=SUM(E2:E5)', true, '#ECFDF5'), num('=ROUND(E7/B7,1)', true), pct('=AVERAGE(G2:G5)', true)] }
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Metric'), hdr('Result', 'right')],
          [
            [txt('Total Spend'), cur('=Campaigns!B7')],
            [txt('Total Pipeline Generated'), cur('=Campaigns!E7')],
            [txt('Blended ROAS'), num('=Campaigns!F7', true)],
          ]
        )
      );
      chartsArr.push([{ id: 'c_camp', title: 'Pipeline by Campaign', type: 'bar', sheetId: 's1', labelRange: 'A2:A5', valueRange: 'E2:E5', color: '#0B57D0' }]);
      return true;
    }

    case 'sheet-event-budget': {
      sheetsArr.push([
        sheetMeta('s1', 'Budget', '#00796B', { 0: 195, 1: 115, 2: 115, 3: 115, 4: 115 }),
        sheetMeta('s2', 'Revenue', '#0F9D58', { 0: 190, 1: 95, 2: 115, 3: 125 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Expense Line'), hdr('Planned', 'right'), hdr('Actual', 'right'), hdr('Variance', 'right'), hdr('Category')],
          [
            [txt('Harbor Studio Venue'), cur('18000'), cur('18000'), cur('=B2-C2'), txt('Venue')],
            [txt('Catering & Coffee'), cur('12500'), cur('13200'), cur('=B3-C3'), txt('Food')],
            [txt('A/V & Livestream'), cur('6500'), cur('5950'), cur('=B4-C4'), txt('Production')],
            [txt('Speaker Travel'), cur('4800'), cur('4300'), cur('=B5-C5'), txt('Speakers')],
            [txt('Badges & Signage'), cur('2200'), cur('2410'), cur('=B6-C6'), txt('Print')],
          ],
          { 7: [txt('Total Event Cost', true, '#F8FAFC'), cur('=SUM(B2:B6)', true), cur('=SUM(C2:C6)', true), cur('=SUM(D2:D6)', true), txt('')] }
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Revenue Stream'), hdr('Units', 'right'), hdr('Price', 'right'), hdr('Total', 'right')],
          [
            [txt('Early-Bird Tickets'), intg('120'), cur('175'), cur('=B2*C2')],
            [txt('Standard Tickets'), intg('95'), cur('250'), cur('=B3*C3')],
            [txt('Sponsor Packages'), intg('4'), cur('5000'), cur('=B4*C4')],
          ],
          {
            5: [txt('Total Revenue', true, '#F8FAFC'), intg('=SUM(B2:B4)'), txt(''), cur('=SUM(D2:D4)', true, '#ECFDF5')],
            6: [txt('Net Event Surplus', true, '#ECFDF5'), txt(''), txt(''), cur('=D6-Budget!C8', true, '#ECFDF5')],
          }
        )
      );
      chartsArr.push([{ id: 'c_evt', title: 'Event Costs by Item', type: 'pie', sheetId: 's1', labelRange: 'A2:A6', valueRange: 'C2:C6', color: '#00796B' }]);
      return true;
    }

    case 'sheet-roadmap-sheet': {
      sheetsArr.push([
        sheetMeta('s1', 'RICE', '#5E35B1', { 0: 230, 1: 90, 2: 85, 3: 100, 4: 85, 5: 100, 6: 110 }),
        sheetMeta('s2', 'Themes', '#1A73E8', { 0: 150, 1: 115 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Feature Idea'), hdr('Reach', 'right'), hdr('Impact', 'right'), hdr('Confidence', 'right'), hdr('Effort', 'right'), hdr('RICE Score', 'right'), hdr('Theme')],
          [
            [txt('Relative-position comment anchors'), intg('4200'), num('3'), pct('0.9'), num('3'), num('=ROUND((B2*C2*D2)/E2,0)', true), txt('Docs')],
            [txt('Streaming 100k-row CSV export'), intg('2400'), num('2.5'), pct('0.85'), num('2'), num('=ROUND((B3*C3*D3)/E3,0)', true), txt('Sheets')],
            [txt('Custom brand slide masters'), intg('3100'), num('2'), pct('0.8'), num('4'), num('=ROUND((B4*C4*D4)/E4,0)', true), txt('Slides')],
            [txt('Forms Slack/webhook alerts'), intg('1900'), num('2'), pct('0.9'), num('1.5'), num('=ROUND((B5*C5*D5)/E5,0)', true), txt('Forms')],
            [txt('Enterprise SAML SSO'), intg('1100'), num('3'), pct('0.95'), num('5'), num('=ROUND((B6*C6*D6)/E6,0)', true), txt('Security')],
          ]
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Theme'), hdr('Avg Score', 'right')],
          ['Docs', 'Sheets', 'Slides', 'Forms', 'Security'].map((th) => [txt(th), num(`=AVERAGEIF(RICE!G2:G6,"${th}",RICE!F2:F6)`)])
        )
      );
      chartsArr.push([{ id: 'c_rice', title: 'RICE Priority Scores', type: 'bar', sheetId: 's1', labelRange: 'A2:A6', valueRange: 'F2:F6', color: '#5E35B1' }]);
      return true;
    }

    case 'sheet-gradebook': {
      sheetsArr.push([
        sheetMeta('s1', 'Grades', '#137333', { 0: 155, 1: 95, 2: 95, 3: 95, 4: 95, 5: 110, 6: 85 }),
        sheetMeta('s2', 'ClassStats', '#0B57D0', { 0: 165, 1: 105 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Student'), hdr('Quizzes 20%', 'right'), hdr('Labs 25%', 'right'), hdr('Midterm 25%', 'right'), hdr('Final 30%', 'right'), hdr('Weighted %', 'right'), hdr('Letter', 'center')],
          [
            [txt('Alice Martin'), num('92'), num('95'), num('88'), num('91'), num('=ROUND(B2*0.2+C2*0.25+D2*0.25+E2*0.3,1)', true), txt('=IF(F2>=90,"A",IF(F2>=80,"B","C"))')],
            [txt('Ben Patel'), num('78'), num('84'), num('81'), num('85'), num('=ROUND(B3*0.2+C3*0.25+D3*0.25+E3*0.3,1)', true), txt('=IF(F3>=90,"A",IF(F3>=80,"B","C"))')],
            [txt('Clara Weber'), num('96'), num('94'), num('93'), num('97'), num('=ROUND(B4*0.2+C4*0.25+D4*0.25+E4*0.3,1)', true), txt('=IF(F4>=90,"A",IF(F4>=80,"B","C"))')],
            [txt('David Kim'), num('74'), num('79'), num('72'), num('77'), num('=ROUND(B5*0.2+C5*0.25+D5*0.25+E5*0.3,1)', true), txt('=IF(F5>=90,"A",IF(F5>=80,"B","C"))')],
            [txt('Eva Rossi'), num('88'), num('90'), num('85'), num('89'), num('=ROUND(B6*0.2+C6*0.25+D6*0.25+E6*0.3,1)', true), txt('=IF(F6>=90,"A",IF(F6>=80,"B","C"))')],
          ],
          { 7: [txt('Class Mean', true, '#F8FAFC'), num('=AVERAGE(B2:B6)', true), num('=AVERAGE(C2:C6)', true), num('=AVERAGE(D2:D6)', true), num('=AVERAGE(E2:E6)', true), num('=AVERAGE(F2:F6)', true, '#ECFDF5'), txt('')] }
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Statistic'), hdr('Score', 'right')],
          [
            [txt('Class Average'), num('=AVERAGE(Grades!F2:F6)')],
            [txt('Highest Score'), num('=MAX(Grades!F2:F6)')],
            [txt('Lowest Score'), num('=MIN(Grades!F2:F6)')],
            [txt('A Grades Count'), intg('=COUNTIF(Grades!G2:G6,"A")')],
          ]
        )
      );
      chartsArr.push([{ id: 'c_grd', title: 'Weighted Student Scores', type: 'bar', sheetId: 's1', labelRange: 'A2:A6', valueRange: 'F2:F6', color: '#137333' }]);
      return true;
    }

    case 'sheet-habit-tracker': {
      sheetsArr.push([
        sheetMeta('s1', 'Habits', '#00796B', { 0: 185, 1: 52, 2: 52, 3: 52, 4: 52, 5: 52, 6: 52, 7: 52, 8: 90, 9: 95 }),
        sheetMeta('s2', 'Summary', '#0F9D58', { 0: 165, 1: 100 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Habit (1=done, 0=miss)'), hdr('Mon', 'center'), hdr('Tue', 'center'), hdr('Wed', 'center'), hdr('Thu', 'center'), hdr('Fri', 'center'), hdr('Sat', 'center'), hdr('Sun', 'center'), hdr('Rate', 'right'), hdr('Goal 5+')],
          [
            [txt('Deep Work (90 min)'), intg('1'), intg('1'), intg('1'), intg('1'), intg('1'), intg('0'), intg('0'), pct('=SUM(B2:H2)/7'), txt('=IF(SUM(B2:H2)>=5,"Hit","Keep Going")')],
            [txt('30-Min Walk / Run'), intg('1'), intg('0'), intg('1'), intg('1'), intg('1'), intg('1'), intg('1'), pct('=SUM(B3:H3)/7'), txt('=IF(SUM(B3:H3)>=5,"Hit","Keep Going")')],
            [txt('Read 20 Pages'), intg('1'), intg('1'), intg('0'), intg('1'), intg('0'), intg('1'), intg('1'), pct('=SUM(B4:H4)/7'), txt('=IF(SUM(B4:H4)>=5,"Hit","Keep Going")')],
            [txt('Inbox Zero'), intg('1'), intg('1'), intg('1'), intg('0'), intg('1'), intg('0'), intg('0'), pct('=SUM(B5:H5)/7'), txt('=IF(SUM(B5:H5)>=5,"Hit","Keep Going")')],
            [txt('Stretch / Mobility'), intg('0'), intg('1'), intg('1'), intg('1'), intg('1'), intg('1'), intg('0'), pct('=SUM(B6:H6)/7'), txt('=IF(SUM(B6:H6)>=5,"Hit","Keep Going")')],
          ]
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Metric'), hdr('Value', 'right')],
          [
            [txt('Avg Weekly Rate'), pct('=AVERAGE(Habits!I2:I6)')],
            [txt('Goals Hit'), intg('=COUNTIF(Habits!J2:J6,"Hit")')],
          ]
        )
      );
      chartsArr.push([{ id: 'c_hab', title: 'Habit Completion %', type: 'bar', sheetId: 's1', labelRange: 'A2:A6', valueRange: 'I2:I6', color: '#00796B' }]);
      return true;
    }

    case 'sheet-vendor-eval': {
      sheetsArr.push([
        sheetMeta('s1', 'Scorecard', '#37474F', { 0: 195, 1: 95, 2: 110, 3: 110, 4: 110 }),
        sheetMeta('s2', 'Weights', '#1A73E8', { 0: 195, 1: 100 }),
      ]);
      setCells(
        doc,
        's1',
        buildRows(
          [hdr('Criterion (1–5 scale)'), hdr('Weight', 'right'), hdr('Workdesk', 'right'), hdr('Vendor B', 'right'), hdr('Vendor C', 'right')],
          [
            [txt('Security & RBAC'), pct('=Weights!B2'), num('5'), num('4'), num('3')],
            [txt('Offline / CRDT Sync'), pct('=Weights!B3'), num('5'), num('2'), num('3')],
            [txt('Suite Completeness'), pct('=Weights!B4'), num('5'), num('4'), num('4')],
            [txt('Open Export Fidelity'), pct('=Weights!B5'), num('4.5'), num('3'), num('3.5')],
            [txt('Total Cost / Value'), pct('=Weights!B6'), num('4.5'), num('3.5'), num('4')],
          ],
          { 7: [txt('Weighted Total (max 5)', true, '#F8FAFC'), pct('=SUM(B2:B6)', true), num('=B2*C2+B3*C3+B4*C4+B5*C5+B6*C6', true, '#ECFDF5'), num('=B2*D2+B3*D3+B4*D4+B5*D5+B6*D6', true), num('=B2*E2+B3*E3+B4*E4+B5*E5+B6*E6', true)] }
        )
      );
      setCells(
        doc,
        's2',
        buildRows(
          [hdr('Criterion'), hdr('Weight', 'right')],
          [
            [txt('Security & RBAC'), pct('0.3')],
            [txt('Offline / CRDT Sync'), pct('0.25')],
            [txt('Suite Completeness'), pct('0.2')],
            [txt('Open Export Fidelity'), pct('0.15')],
            [txt('Total Cost / Value'), pct('0.1')],
          ]
        )
      );
      chartsArr.push([{ id: 'c_ven', title: 'Workdesk Criterion Scores', type: 'bar', sheetId: 's1', labelRange: 'A2:A6', valueRange: 'C2:C6', color: '#37474F' }]);
      return true;
    }

    default:
      return false;
  }
}
