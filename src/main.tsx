import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// монтируем SPA в #root из index.html
createRoot(document.getElementById('root')!).render(<App />);
