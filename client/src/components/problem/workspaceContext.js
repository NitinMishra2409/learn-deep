import { createContext, useContext } from 'react';

// Lets a panel ask the workspace to bring another section into view:
//   reveal('attempt' | 'tools' | 'statement' | 'solution')
// Tiled layout switches tab; the wide layout scrolls the right pane. No-op outside a workspace.
export const WorkspaceContext = createContext({ reveal: () => {} });
export const useWorkspace = () => useContext(WorkspaceContext);
