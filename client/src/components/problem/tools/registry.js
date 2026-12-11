import CodeTool from './CodeTool.jsx';
import DrillTool from './DrillTool.jsx';
import MathTool from './MathTool.jsx';
import ProjectTool from './ProjectTool.jsx';

// EXTENSION POINT: the "Tools" area of the Problem Workspace, one entry per Problem kind.
//   title       heading of the Tools panel for that kind
//   Component   rendered with no props; read everything from useProblemContext()
// `code` is the CodeMirror C++17 workbench (CodeTool.jsx); #40 polishes `project`, `drill` and `math`.
export const TOOL_PANELS = {
  code: { title: 'C++ workbench', Component: CodeTool },
  project: { title: 'Repository handoff', Component: ProjectTool },
  drill: { title: 'Practice folder', Component: DrillTool },
  math: { title: 'Paper work', Component: MathTool },
};
