/** /api/workflow, /api/reports, /api/platform/tenants, /api/blockchain registries. Keys `error.<code>`; see ./index.ts. */
export const LIFECYCLE_EN = {
  // Report lifecycle (server/reports/lifecycle.ts, server/reports/publish.ts)
  'error.report_exists': 'This reporting period already has a report.',
  'error.period_not_found': 'Reporting period not found.',
  'error.owner_is_signatory': 'The report owner cannot also sign it off.',
  'error.owner_not_eligible': 'The chosen owner does not have permission to author reports.',
  'error.signatory_not_eligible': 'Every signatory needs report sign-off permission.',
  'error.reviewer_not_eligible': 'The chosen reviewer does not have permission to review report sections.',
  'error.unknown_section': 'One of the chosen sections is not in the report outline.',
  'error.report_frozen': 'The report is frozen for sign-off. Withdraw the candidate version to change it.',
  'error.report_state': 'The report is no longer open for drafting. Reload and try again.',
  'error.reviewer_is_owner': 'The reviewer must be someone other than the section owner.',
  'error.not_editable': 'This section is read-only in its current state.',
  'error.locked_by_other': 'Someone else is editing this section. Try again when they have finished.',
  'error.citation_in_other_section': 'That figure is already cited in another section.',
  'error.unknown_citation': 'The section cites a figure that does not belong to this report.',
  'error.source_not_found': "That value is not in this report's reporting year.",
  'error.source_not_approved': 'The source value has not been approved yet.',
  'error.gate_failed': 'Some checks are not met yet. See the list of open items.',
  'error.content_changed': 'The report changed after you opened it. Read the current version.',
  'error.resolution_required': 'Enter the board resolution number.',
  'error.invalid_resolution': 'The board meeting date must be a valid date between the freeze date and today.',
  'error.snapshot_missing':
    'This report was published before frozen snapshots existed. Publish it again to export a Word file.',

  // Share links and verification (server/reports/public.ts)
  'error.password_required': 'This report is password-protected. Enter the password.',
  'error.password_invalid': 'The password is not correct.',
  'error.revoked': 'This link has been revoked.',
  'error.expired': 'This link has expired.',

  // Evidence files (server/workflow)
  'error.upload_missing': 'The uploaded file was not found. Upload it again.',
  'error.empty_file': 'The file is empty.',
  'error.already_recorded': 'This file is already recorded.',
  'error.link_expired': 'This download link has expired. Open the file again from Nexus.',
  'error.workflow_retired': 'This workflow was retired. Values now go through assignments: submit, review and approve.',

  // Ledger anchoring (server/ledger)
  'error.chain_empty': 'The ledger has no records yet, so there is nothing to anchor.',
  'error.anchor_failed': 'The timestamp service could not anchor the ledger. Try again later.',

  // Platform console (server/platform/tenants)
  'error.not_on_trial': 'This organisation is not on a trial.',
  'error.no_change': 'Nothing changed: the organisation is already in that state.',
  'error.support_access_required':
    'You need an approved support access grant for this organisation that has not expired.',
  'error.already_requested': 'A support access request is already waiting for this organisation.',
  'error.unknown_framework': 'One or more frameworks are not in the catalogue.',
} as const

export const LIFECYCLE_ZH: Record<keyof typeof LIFECYCLE_EN, string> = {
  'error.report_exists': '该报告期已有报告。',
  'error.period_not_found': '未找到该报告期。',
  'error.owner_is_signatory': '报告负责人不能同时担任签署人。',
  'error.owner_not_eligible': '所选负责人没有撰写报告的权限。',
  'error.signatory_not_eligible': '每位签署人都须具备报告签署权限。',
  'error.reviewer_not_eligible': '所选审核人没有审核报告章节的权限。',
  'error.unknown_section': '所选章节中有不属于报告大纲的章节。',
  'error.report_frozen': '报告已冻结待签署。如需修改，请先撤回候选版本。',
  'error.report_state': '报告已不在撰写阶段，请刷新后重试。',
  'error.reviewer_is_owner': '审核人不能是章节负责人本人。',
  'error.not_editable': '该章节在当前状态下不可编辑。',
  'error.locked_by_other': '他人正在编辑该章节，请待其完成后重试。',
  'error.citation_in_other_section': '该数据已在其他章节中引用。',
  'error.unknown_citation': '该章节引用了不属于本报告的数据。',
  'error.source_not_found': '该数据不属于本报告的报告年度。',
  'error.source_not_approved': '来源数据尚未审核通过。',
  'error.gate_failed': '尚有检查项未满足，请查看待处理事项。',
  'error.content_changed': '您打开后报告已有改动，请阅读最新版本。',
  'error.resolution_required': '请填写董事会决议编号。',
  'error.invalid_resolution': '董事会会议日期须为有效日期，且介于冻结日期与今天之间。',
  'error.snapshot_missing': '该报告发布于冻结快照功能上线之前，请重新发布后再导出 Word 文档。',

  'error.password_required': '该报告受密码保护，请输入密码。',
  'error.password_invalid': '密码不正确。',
  'error.revoked': '该链接已被撤销。',
  'error.expired': '该链接已过期。',

  'error.upload_missing': '未找到已上传的文件，请重新上传。',
  'error.empty_file': '文件为空。',
  'error.already_recorded': '该文件已登记。',
  'error.link_expired': '下载链接已过期，请在 Nexus 中重新打开文件。',
  'error.workflow_retired': '该流程已停用。数据现通过填报任务提交、审核和审批。',

  'error.chain_empty': '存证链尚无记录，无需锚定。',
  'error.anchor_failed': '时间戳服务未能完成存证锚定，请稍后重试。',

  'error.not_on_trial': '该组织未处于试用期。',
  'error.no_change': '该组织已处于所选状态，无需变更。',
  'error.support_access_required': '您需要获得该组织批准且仍在有效期内的支持访问授权。',
  'error.already_requested': '已有一项支持访问申请在等待该组织处理。',
  'error.unknown_framework': '部分披露框架不在框架目录中。',
}
