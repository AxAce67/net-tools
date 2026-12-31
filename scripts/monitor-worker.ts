import { configured } from '../src/lib/server/monitor/store';
import { startMonitoring } from '../src/lib/server/monitor/worker';
if (!configured()) throw Error('Missing monitor configuration');
startMonitoring(true);
