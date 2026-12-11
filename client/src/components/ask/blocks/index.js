// One drawing component per building block, keyed by the step script's "block" (ADR 0003).
// Each component gets { step }: one step's state as the server's src/blocks/<name>.js defines it.
import { ArrayBlock } from './ArrayBlock.jsx';
import { GridBlock } from './GridBlock.jsx';
import { StackBlock } from './StackBlock.jsx';
import { TreeBlock } from './TreeBlock.jsx';

export const BLOCKS = {
  array: ArrayBlock,
  grid: GridBlock,
  stack: StackBlock,
  tree: TreeBlock,
};
