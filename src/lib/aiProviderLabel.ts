import { DEFAULT_MAINLAND_PROVIDER_LABEL } from '../../shared/aiProvider'

/** Minimal translate signature: the `t` from `useTranslation()`. */
type TFn = (key: string, options?: Record<string, unknown>) => string

/**
 * The AI provider's name as shown to people. A label the deployment chose
 * (a product name such as "Qwen") is shown as is; the server's English
 * placeholder for an unnamed mainland model is replaced by the translated
 * provider name, so a Chinese screen never shows it.
 */
export function aiProviderLabel(t: TFn, ai: { provider: string; provider_label: string }): string {
  if (!ai.provider_label || ai.provider_label === DEFAULT_MAINLAND_PROVIDER_LABEL) {
    return t(`settings.ai.providers.${ai.provider}.name`, { defaultValue: ai.provider_label })
  }
  return ai.provider_label
}
