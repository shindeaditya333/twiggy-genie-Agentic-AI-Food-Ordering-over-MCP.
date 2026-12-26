import dns from 'node:dns';
dns.setDefaultResultOrder('ipv4first');

import { createApp } from '../apps/api/src/app.js';

const app = createApp();

export default app;
