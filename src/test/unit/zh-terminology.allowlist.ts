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

const AI_STATUTORY =
  'The generated-content label (and copy that quotes it) keeps the statutory 人工智能生成 wording; it must match what is printed on the content.'
const AI_SERVER = 'Server AI strings are owned by the AI workstream and carry the statutory label wording.'

export const ZH_ALLOW: Record<string, ZhAllow[]> = {
  'group-bot': [
    { path: 'zh/notifyChannels.json:envFallback.title', why: GROUP_WEBHOOK },
    { path: 'zh/notifyChannels.json:channels.wecom.body', why: GROUP_WEBHOOK },
    { path: 'zh/settings.json:channels.description', why: GROUP_WEBHOOK },
    { path: 'server/i18n/messages.ts:notify.webhook_test.body', why: GROUP_WEBHOOK },
    { path: 'server/i18n/messages.ts:error.wecom_secret_unsupported', why: GROUP_WEBHOOK },
  ],
  'cjk-name-placeholder-space': [
    {
      path: 'zh/apiKeys.json:table.revokeNamed',
      why: '{{name}} is an API key label (a technical identifier), not a person.',
    },
  ],
  'cjk-halfwidth-punct': [
    {
      path: 'server/reports/i18n.ts:doc.keywords',
      why: 'PDF/DOCX keyword metadata: readers split the list on the ASCII comma.',
    },
  ],
  'ai-full-name': [
    { path: /^zh\/components\.json:aiLabel\.(text|title)$/, why: AI_STATUTORY },
    { path: /^zh\/aiReport\.json:label\.(generated|review)$/, why: AI_STATUTORY },
    {
      path: /^zh\/aiReport\.json:(assurances\.labelled|toast\.copied|toast\.insertBody|empty\.body)$/,
      why: AI_STATUTORY,
    },
    { path: 'zh/anomalyPage.json:ai.generatedNote', why: AI_STATUTORY },
    { path: /^server\/i18n\/messages\.ts:ai\.(label|disabled)$/, why: AI_SERVER },
  ],
}
