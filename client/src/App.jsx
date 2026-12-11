import { BrowserRouter, Route, Routes } from 'react-router';
import { Shell } from './components/Shell.jsx';
import { appBase } from './lib/base.js';
import Today from './routes/Today.jsx';
import Track from './routes/Track.jsx';
import Problem from './routes/Problem.jsx';
import Review from './routes/Review.jsx';
import NotFound from './routes/NotFound.jsx';

// Route table. Each later screen replaces the placeholder component behind its path;
// Shell (Top Bar) stays mounted around all of them.
export default function App() {
  return (
    <BrowserRouter basename={appBase()}>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Today />} />
          <Route path="tracks/:trackId" element={<Track />} />
          <Route path="problem" element={<Problem />} />
          <Route path="review" element={<Review />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
