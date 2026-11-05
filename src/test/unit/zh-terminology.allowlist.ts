/**
 * Justified exceptions to the zh terminology gate (src/i18n/zhTerminology.ts).
 * Keyed by rule id. `path` is an exact string or a RegExp over the hit path
 * reported by zh-terminology.test.ts (`<source>:<key>`).
 *
 * Keep this short. Every entry states why the flagged wording is correct.
 */
export interface ZhAllow {
  path: RegExp | string
  why: string
}

const GROUP_WEBHOOK = 'Describes a real WeCom/DingTalk/Feishu group webhook, which those products call 群机器人.'

export const ZH_ALLOW: Record<string, ZhAllow[]> = {
  'group-bot': [
    { path: 'zh/notifyChannels.json:envFallback.title', why: GROUP_WEBHOOK },
    { path: 'zh/notifyChannels.json:channels.wecom.body', why: GROUP_WEBHOOK },
    { path: 'zh/settings.json:channels.description', why: GROUP_WEBHOOK },
    { path: 'api/_i18n.ts:notify.webhook_test.body', why: GROUP_WEBHOOK },
  ],
  'cjk-name-placeholder-space': [
    { path: 'zh/apiKeys.json:table.revokeNamed', why: '{{name}} is an API key label (a technical identifier), not a person.' },
    { path: 'zh/connectorsPage.json:cn.mappingsCaption', why: '{{name}} is a connector product name (SAP, Kingdee …), a technical identifier.' },
  ],
  'cjk-halfwidth-punct': [
    { path: 'api/_reportI18n.ts:doc.keywords', why: 'PDF/DOCX keyword metadata: readers split the list on the ASCII comma.' },
  ],
}
