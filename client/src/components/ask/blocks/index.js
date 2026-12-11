// One drawing component per building block, keyed by the step script's "block" (ADR 0003).
// Each component gets { step }: one step's state as the server's src/blocks/<name>.js defines it.
import { ArrayBlock } from './ArrayBlock.jsx';
import { GraphBlock } from './GraphBlock.jsx';
import { GridBlock } from './GridBlock.jsx';
import { StackBlock } from './StackBlock.jsx';

export const BLOCKS = {
  array: ArrayBlock,
  graph: GraphBlock,
  grid: GridBlock,
  stack: StackBlock,
};
