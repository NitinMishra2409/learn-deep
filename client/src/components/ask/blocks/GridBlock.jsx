// Block "grid" (see src/blocks/grid.js for its step state).
// A table of cells; pointer names sit under the value of the cell they point at.
export function GridBlock({ step }) {
  const at = (positions, r, c) => positions.some(([row, col]) => row === r && col === c);
  const names = (r, c) => Object.entries(step.pointers).filter(([, position]) => at([position], r, c)).map(([name]) => name);
  return (
    <table aria-label="Grid" className="border-separate border-spacing-1">
      <tbody>
        {step.grid.map((row, r) => (
          <tr key={r}>
            {row.map((value, c) => {
              const lit = at(step.highlight, r, c);
              const label = `Row ${r}, column ${c}: ${value ?? 'empty'}${lit ? ', highlighted' : ''}${names(r, c).length ? `, ${names(r, c).join(', ')}` : ''}`;
              return (
                <td key={c} aria-label={label} className={`h-10 w-10 rounded-md border p-0 text-center align-middle font-mono text-sm transition-colors duration-300 ${lit ? 'border-accent bg-accent/20' : 'border-line-strong bg-raised'}`}>
                  <span className="block leading-tight">{value ?? ''}</span>
                  <span className="block font-mono text-[10px] leading-tight text-accent">{names(r, c).join(' ')}</span>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
