import * as Sentry from '@sentry/nextjs';
import { errorTrackingOptions } from './lib/errorTracking';

Sentry.init(errorTrackingOptions);
