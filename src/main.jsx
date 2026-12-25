import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import './services/apiClient';
import './superadmin/auth/superAdminAuthService';
import { refreshActiveEndpoint } from './services/endpointBootstrap';

async function bootstrap() {
  await refreshActiveEndpoint();

  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

bootstrap();
