/** Data, AI, connectors, dashboards, analytics, calculators (fork A route group). Keys `error.<code>`; see ./index.ts. */
export const DATA_EN = {
  // Data records
  'error.facility_not_found': 'Facility not found in this organisation.',
  'error.data_value_not_found': 'Data point not found in this organisation.',
  'error.footnote_not_found': 'Footnote not found.',
  'error.invalid_period': 'The period is not valid: the end date must not be before the start date.',
  'error.certificate_not_found': 'Green electricity certificate not found.',
  'error.credit_not_found': 'Carbon credit not found.',
  'error.organisation_not_found': 'Organisation not found.',
  'error.assignment_not_found': 'Assignment not found in this organisation.',

  // Emission factors and calculators
  'error.emission_factor_not_found': 'Emission factor not found.',
  'error.emission_factor_unavailable':
    'No emission factor in the library matches this activity and region. Add one under Emission factors, or choose another region.',
  'error.calculator_not_server_computable':
    'This Scope 3 category is calculated in the calculator page, not by the API.',
  'error.unknown_calculator_method': 'Unknown calculator or calculation method.',

  // AI
  'error.ai_disabled': 'AI features are turned off for this organisation.',
  'error.ai_not_configured': 'The AI service for this organisation is not set up on this deployment.',
  'error.ai_provider_failed': 'The AI service did not complete the request. Try again shortly.',
  'error.ai_budget_exceeded': "Today's AI allowance for this organisation is used up. It resets at 00:00 UTC.",
  'error.ai_refused': 'The AI declined this request. Rephrase it and try again.',
  'error.ai_draft_not_found': 'AI draft not found.',
  'error.ai_draft_empty': 'The AI draft has no text to insert.',
  'error.ai_block_not_found': 'The place to insert the text no longer exists. Reload the section.',
  'error.ai_last_message_not_user': 'The last message of the conversation must be yours.',
  'error.ai_match_not_found': 'AI emission-factor suggestion not found.',
  'error.ai_match_invalid':
    'The AI suggested an emission factor outside the candidate list. Try again or choose a factor manually.',
  'error.ef_candidates_not_found':
    'No emission factors match these filters. Load the factor library or relax the filters.',
  'error.ai_extraction_not_found': 'AI extraction not found.',
  'error.ai_extraction_failed': 'The AI could not extract a value from this document.',
  'error.ai_extraction_incomplete': 'The AI extraction is missing the value or its confidence.',
  'error.ai_unsupported_file_type': 'AI extraction supports PDF, PNG, JPEG and Excel files only.',
  'error.ai_unsupported_input': 'The AI service for this organisation cannot read this file type.',
  'error.evidence_file_missing': 'The supporting document has no stored file.',
  'error.spreadsheet_unreadable': 'The spreadsheet could not be read. Check that it is a valid Excel file.',
  'error.anomaly_not_found': 'Anomaly not found.',
  'error.framework_disclosures_not_found': 'No disclosures are defined for framework “{{framework}}”.',

  // Connectors
  'error.template_not_found': 'Import template not found.',
  'error.connection_not_found': 'Connection not found.',
  'error.connector_not_available': 'The connector “{{provider}}” is not available.',
  'error.connector_not_oauth': '{{provider}} connects with credentials, not OAuth sign-in.',
  'error.connector_oauth_not_configured': 'Sign-in for this connector is not set up on this deployment.',
  'error.connector_reauthorize': 'The stored credentials for this connection could not be read. Reconnect it.',
  'error.connector_sync_failed': 'The sync with the source system failed. See the sync history for details.',
  'error.connector_credentials_missing': 'The connection is missing credentials or required settings.',
  'error.connector_http_error': 'The source system rejected the request.',
  'error.connector_test_failed': 'The source system could not be reached.',
} as const

export const DATA_ZH: Record<keyof typeof DATA_EN, string> = {
  'error.facility_not_found': '本组织中不存在该基地。',
  'error.data_value_not_found': '本组织中不存在该数据项。',
  'error.footnote_not_found': '脚注不存在。',
  'error.invalid_period': '期间无效：结束日期不得早于开始日期。',
  'error.certificate_not_found': '绿色电力证书不存在。',
  'error.credit_not_found': '碳信用不存在。',
  'error.organisation_not_found': '组织不存在。',
  'error.assignment_not_found': '本组织中不存在该填报任务。',

  'error.emission_factor_not_found': '排放因子不存在。',
  'error.emission_factor_unavailable':
    '排放因子库中没有与该活动及地区匹配的排放因子。请在“排放因子”中添加，或选择其他地区。',
  'error.calculator_not_server_computable': '该范围3 类别需在计算器页面中计算，不支持通过 API 计算。',
  'error.unknown_calculator_method': '计算器或计算方法不存在。',

  'error.ai_disabled': '本组织已关闭 AI 功能。',
  'error.ai_not_configured': '当前部署尚未配置本组织使用的 AI 服务。',
  'error.ai_provider_failed': 'AI 服务未能完成请求，请稍后重试。',
  'error.ai_budget_exceeded': '本组织今日的 AI 用量已用完，将于 UTC 00:00 重置。',
  'error.ai_refused': 'AI 未处理该请求，请调整表述后重试。',
  'error.ai_draft_not_found': 'AI 草稿不存在。',
  'error.ai_draft_empty': 'AI 草稿没有可插入的内容。',
  'error.ai_block_not_found': '插入位置已不存在，请重新加载该章节。',
  'error.ai_last_message_not_user': '对话的最后一条消息须由您发出。',
  'error.ai_match_not_found': 'AI 排放因子匹配建议不存在。',
  'error.ai_match_invalid': 'AI 建议的排放因子不在候选范围内。请重试或手动选择排放因子。',
  'error.ef_candidates_not_found': '没有符合筛选条件的排放因子。请导入排放因子库或放宽筛选条件。',
  'error.ai_extraction_not_found': 'AI 识别记录不存在。',
  'error.ai_extraction_failed': 'AI 未能从该文件中识别出数值。',
  'error.ai_extraction_incomplete': 'AI 识别结果缺少数值或置信度。',
  'error.ai_unsupported_file_type': 'AI 识别仅支持 PDF、PNG、JPEG 和 Excel 文件。',
  'error.ai_unsupported_input': '本组织使用的 AI 服务无法读取该文件类型。',
  'error.evidence_file_missing': '该佐证材料没有已存储的文件。',
  'error.spreadsheet_unreadable': '表格读取失败，请确认是有效的 Excel 文件。',
  'error.anomaly_not_found': '异常预警记录不存在。',
  'error.framework_disclosures_not_found': '披露框架“{{framework}}”下未定义披露项。',

  'error.template_not_found': '导入模板不存在。',
  'error.connection_not_found': '数据接入不存在。',
  'error.connector_not_available': '数据接入“{{provider}}”不可用。',
  'error.connector_not_oauth': '{{provider}} 通过账号凭据接入，不使用 OAuth 授权登录。',
  'error.connector_oauth_not_configured': '当前部署尚未配置该数据接入的授权登录。',
  'error.connector_reauthorize': '已保存的凭据读取失败，请重新接入。',
  'error.connector_sync_failed': '与源系统同步失败，详情请查看同步记录。',
  'error.connector_credentials_missing': '该数据接入缺少凭据或必填设置。',
  'error.connector_http_error': '源系统拒绝了该请求。',
  'error.connector_test_failed': '源系统连接失败。',
}
