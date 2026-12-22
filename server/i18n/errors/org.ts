/** /api/org registry (server/org/actions). Keys `error.<code>`; see ./index.ts. */
export const ORG_EN = {
  // Collection routing (server/collection/collection.ts validateRouting)
  'error.routing_user_not_found': 'The reviewer or approver is not an active user of this organisation.',
  'error.routing_conflict': 'The reviewer and the approver must be different people.',
  'error.routing_permission': 'The chosen reviewer or approver does not have the permission this step needs.',

  // Assignments
  'error.period_locked': 'This reporting period is locked or published. No further edits are allowed.',
  'error.version_required': 'Send the version you edited (expected_version or If-Match).',
  'error.edit_conflict': 'Someone else changed this item since you opened it. Review their changes and try again.',
  'error.evidence_not_found': 'One of the attached supporting documents was not found.',
  'error.empty_patch': 'Nothing to change.',
  'error.in_workflow': 'This item is in review or has been approved. It cannot be deleted; reassign it instead.',
  'error.nothing_to_chase': 'There is nobody to remind for this item.',
  'error.chase_too_soon': 'A reminder was already sent in the last 24 hours.',
  'error.too_many': 'Bulk assignment is capped at 500 items per request ({{count}} matched). Narrow the filter.',
  'error.entity_required': 'Choose a reporting unit; this organisation has no group-level unit to default to.',

  // Assignment state machine (shared/workflow/assignmentFsm.ts)
  'error.illegal_transition': 'This item cannot move to that status from its current status.',
  'error.sod_violation': 'The person who prepares or submits the data cannot also review or approve it.',
  'error.reason_required': 'Give a reason when returning or reopening an item.',
  'error.unknown_status': 'Unknown status.',
  'error.not_assigned': 'This item is not assigned to you.',
  'error.out_of_scope': 'This item belongs to a unit outside your scope.',

  // Organisation tree and membership
  'error.invalid_type': 'Unknown unit type.',
  'error.invalid_parent': 'A unit of this type cannot sit under the chosen parent.',
  'error.cycle': 'A unit cannot be moved under itself or one of its sub-units.',
  'error.entity_in_use': 'This unit has assignments. Reassign them first.',
  'error.role_not_found': 'Role not found in this organisation.',
  'error.framework_not_licensed': 'This framework is not licensed for your organisation.',
  'error.cutoff_after_deadline': 'The data cut-off date must be on or before the submission deadline.',

  // Anomalies and reference data
  'error.reason_too_short': 'Give a reason of at least 10 characters.',
  'error.questionnaire_item_not_found': 'Disclosure item not found.',

  // Assurance
  'error.upload_link_inactive':
    'The upload link is no longer active: the statement was already signed or the request was withdrawn.',
  'error.assurance_not_pending': 'Only pending assurance requests can be changed.',
  'error.assurance_token_invalid': 'This upload link is invalid or has expired.',
  'error.assurance_already_signed': 'This assurance request has already been signed.',
  'error.assurance_withdrawn': 'This assurance request was withdrawn.',
  'error.invalid_pdf': 'The assurance statement must be a PDF file.',
  'error.statement_too_large': 'The assurance statement is larger than 10 MB.',
} as const

export const ORG_ZH: Record<keyof typeof ORG_EN, string> = {
  'error.routing_user_not_found': '审核人或审批人不是本组织的在用账号。',
  'error.routing_conflict': '审核人与审批人不能为同一人。',
  'error.routing_permission': '所选审核人或审批人不具备该环节所需的权限。',

  'error.period_locked': '该报告期已锁定或已发布，不能再修改。',
  'error.version_required': '请提交您所编辑的版本号（expected_version 或 If-Match）。',
  'error.edit_conflict': '您打开后，他人已修改该事项。请查看对方的修改后重试。',
  'error.evidence_not_found': '所附佐证材料中有文件不存在。',
  'error.empty_patch': '没有需要修改的内容。',
  'error.in_workflow': '该事项正在审核或已审核通过，不能删除，请改为重新指派。',
  'error.nothing_to_chase': '该事项当前没有可催办的人。',
  'error.chase_too_soon': '24 小时内已催办过一次。',
  'error.too_many': '批量指派每次最多 500 项（当前匹配 {{count}} 项），请缩小筛选范围。',
  'error.entity_required': '请选择填报单位；本组织尚无可默认使用的集团单位。',

  'error.illegal_transition': '该事项不能从当前状态变更为所选状态。',
  'error.sod_violation': '数据的填报人或提交人不能同时审核或审批该数据。',
  'error.reason_required': '退回或重新打开事项时请填写原因。',
  'error.unknown_status': '未知的状态。',
  'error.not_assigned': '该事项未指派给您。',
  'error.out_of_scope': '该事项所属单位不在您的管理范围内。',

  'error.invalid_type': '未知的单位类型。',
  'error.invalid_parent': '该类型的单位不能设在所选上级单位之下。',
  'error.cycle': '单位不能移到其自身或其下属单位之下。',
  'error.entity_in_use': '该单位下仍有填报任务，请先重新指派。',
  'error.role_not_found': '本组织中不存在该角色。',
  'error.framework_not_licensed': '贵组织未开通该披露框架。',
  'error.cutoff_after_deadline': '数据截止日不得晚于报送截止日。',

  'error.reason_too_short': '请填写不少于 10 个字的原因。',
  'error.questionnaire_item_not_found': '未找到该披露事项。',

  'error.upload_link_inactive': '上传链接已失效：鉴证报告已签署，或鉴证申请已撤回。',
  'error.assurance_not_pending': '只能修改待处理的鉴证申请。',
  'error.assurance_token_invalid': '上传链接无效或已过期。',
  'error.assurance_already_signed': '该鉴证申请已签署。',
  'error.assurance_withdrawn': '该鉴证申请已撤回。',
  'error.invalid_pdf': '鉴证报告须为 PDF 文件。',
  'error.statement_too_large': '鉴证报告超过 10 MB。',
}
