// The preview sender (SPEC B33, PLAN §2 h): it sends nothing and hands the code back for the
// screen to show under "Preview: no message was sent". It works only while the preview gate is on
// (DESHMAP_PREVIEW_KEY not empty), whatever DESHMAP_*_TRANSPORT says, so it cannot outlive the
// private preview.

import { previewGateOn } from '../../security/gate';
import type { Sender } from './index';

export const screenSender: Sender = {
  transport: 'screen',
  ways: ['email', 'mobile'],
  setUp: (env) => previewGateOn(env),
  async send(message, { env }) {
    if (!previewGateOn(env)) return { ok: false, why: 'refused' };
    return { ok: true, id: 'screen', shown: message.code };
  },
};
