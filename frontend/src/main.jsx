import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
// Global styles come before the app modules so that feature CSS imported by components wins the cascade.
import '@fontsource-variable/manrope';
import './styles/tokens.css';
import './styles/base.css';
import './styles/brand.css';
import './styles/design.css';
import './styles/tailwind.css';
import './styles/modules.css';
import App from './app/App';
import {Login} from './pages/Login';

function recoveryToken() {
  const [path, query] = window.location.hash.split('?');
  return path === '#/reset-password' ? new URLSearchParams(query).get('token') ?? '' : null;
}

function Root() {
  const [token, setToken] = useState(recoveryToken);
  useEffect(() => {
    const update = () => setToken(recoveryToken());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  if (token !== null) return <Login key={token} resetToken={token} onExitReset={() => {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setToken(null);
  }}/>;
  return <App/>;
}

createRoot(document.getElementById('root')).render(<Root/>);
