import { Routes, Route } from 'react-router-dom';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { ResortPage } from './pages/ResortPage';
import { ComparePage } from './pages/ComparePage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/compare" element={<ComparePage />} />
        <Route path="/resort/:slug" element={<ResortPage />} />
      </Route>
    </Routes>
  );
}
