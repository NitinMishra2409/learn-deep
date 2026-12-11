import { Badge } from '../../ui/index.jsx';
import { setTool, useProblemContext } from '../../state/problemStore.js';
import { Editorial } from './Editorial.jsx';
import { SectionHeading } from './bits.jsx';
import { useWorkspace } from './workspaceContext.js';

export function StatementPanel() {
  const { problem, kind } = useProblemContext();
  const { reveal } = useWorkspace();
  // Code Problems: Input examples can be dropped straight into the runner's custom input.
  const onUseInput = kind === 'code'
    ? (input) => { setTool({ customInput: `${input}\n` }); reveal('tools'); }
    : undefined;
  return (
    <section aria-labelledby="statement-heading" className="min-w-0">
      <SectionHeading id="statement-heading" aside={problem.batch && <Badge>Batch {problem.batch}</Badge>}>Statement</SectionHeading>
      <Editorial text={problem.statement} onUseInput={onUseInput} />
    </section>
  );
}
