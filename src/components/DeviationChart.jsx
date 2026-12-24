import { DEVIATION_ROWS, getDeviations } from '../utils/deviations';

const DEALER_UPCARDS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const ROWS = [...DEVIATION_ROWS, ['insurance', 'Insurance']];

const ACTION_BY_CODE = { D: 'double', H: 'hit', P: 'split', R: 'surrender', S: 'stand' };

const cellsFor = (deviations, hand, dealer) => {
  if (hand === 'insurance') {
    return dealer === 11 ? [{ code: 'Take ≥ +3', action: 'insurance', context: null }] : [];
  }
  return deviations
    .filter(deviation => deviation.cell.hand === hand && deviation.cell.dealer === dealer)
    .map(deviation => ({
      action: ACTION_BY_CODE[deviation.cell.code[0]] || 'hit',
      code: deviation.cell.code,
      context: deviation.cell.surrender,
    }))
    // With surrender on the table, show the surrender-game index first and
    // the no-surrender index (for split or three-card hands) as a footnote.
    .sort((a, b) => (a.context === 'with' ? -1 : 0) - (b.context === 'with' ? -1 : 0));
};

export default function DeviationChart({ rules }) {
  const surrenderOffered = rules?.lateSurrender !== false;
  const deviations = getDeviations(rules);
  // Only the rows this table's index set actually uses.
  const rows = ROWS
    .map(([hand, label]) => ({ hand, label, cells: DEALER_UPCARDS.map(dealer => cellsFor(deviations, hand, dealer)) }))
    .filter(row => row.cells.some(cells => cells.length > 0));

  return (
    <div className="strategy-charts deviation-charts">
      <div className="chart-legend" aria-label="Deviation legend">
        <span className="is-stand">S Stand</span>
        <span className="is-hit">H Hit</span>
        <span className="is-double">D Double</span>
        <span className="is-split">P Split</span>
        <span className="is-surrender">R Surrender</span>
        <span className="is-insurance">Take insurance</span>
      </div>
      <p className="section-intro">
        Each cell is the count at which the play changes from basic strategy. “S ≥ +3” means stand at TC +3 or higher, and “H ≤ −1” means hit at TC −1 or lower. RC marks the running-count plays: RC&gt;0 is any positive running count and RC&lt;0 any negative one. Double falls back to the basic play when you cannot double.
        {surrenderOffered && ' Grey footnotes are the indices for hands where surrender is not available (split or three-card hands).'}
      </p>
      <div className="chart-scroll">
        <table className="strategy-chart deviation-chart">
          <thead>
            <tr>
              <th aria-label="Your hand" />
              {DEALER_UPCARDS.map(value => <th key={value}>{value === 11 ? 'A' : value}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ hand, label, cells: rowCells }) => (
              <tr key={hand}>
                <th scope="row">{label}</th>
                {DEALER_UPCARDS.map((dealer, index) => {
                  const cells = rowCells[index];
                  const primary = cells[0];
                  const secondary = cells.slice(1);
                  return (
                    <td key={dealer} className={primary ? `is-${primary.action}` : 'is-empty'}>
                      {primary && <span className="deviation-primary">{primary.code}</span>}
                      {secondary.map(cell => (
                        <small key={cell.code} className="deviation-secondary" title="When surrender is unavailable">
                          {cell.code}
                        </small>
                      ))}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
