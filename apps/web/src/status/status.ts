// The status page (resilience and security RS-12): content/site/status.json, built into the
// static site. A bad file fails the build. Changed from the back office through a pull request.
import raw from '../../../../content/site/status.json';
import { buildStatus } from '../../../../packages/settings/src/status';

export const status = buildStatus(raw);
