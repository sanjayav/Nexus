/**
 * Collection assignments (server/collection/collection.ts — the one workflow pipeline).
 * update-assignment and chase-assignment are open to every member: the
 * state machine, four-eyes rule, named routing and entity scope decide.
 */
import { q } from '../../http/validate.js'
import * as collection from '../../collection/collection.js'
import {
  addAssignmentBody,
  bulkAddAssignmentsBody,
  chaseAssignmentBody,
  removeAssignmentBody,
  updateAssignmentBody,
} from '../../../shared/contracts/org.js'
import { orgAction, viewQuery, VIEW } from '../kit.js'

export const views = {
  assignments: orgAction({
    permission: 'workflow.view',
    schema: viewQuery('assignments', {}),
    run: (ctx) => collection.listAssignments(ctx),
  }),
  'my-assignments': orgAction({
    permission: VIEW,
    schema: viewQuery('my-assignments', { overdue: q.string(5).optional() }),
    run: (ctx, input) => collection.listAssignments(ctx, { mine: true, overdueOnly: input.overdue === '1' }),
  }),
}

export const actions = {
  'add-assignment': orgAction({
    permission: 'admin.assignments',
    schema: addAssignmentBody,
    run: (ctx, b) => collection.addAssignment(ctx, b),
  }),
  'bulk-add-assignments': orgAction({
    permission: 'admin.assignments',
    schema: bulkAddAssignmentsBody,
    run: (ctx, b) => collection.bulkAddAssignments(ctx, b),
  }),
  'update-assignment': orgAction({
    permission: 'member',
    schema: updateAssignmentBody,
    run: (ctx, b) => collection.updateAssignment(ctx, b),
  }),
  'remove-assignment': orgAction({
    permission: 'admin.assignments',
    schema: removeAssignmentBody,
    run: (ctx, b) => collection.removeAssignment(ctx, b),
  }),
  'chase-assignment': orgAction({
    permission: 'member',
    schema: chaseAssignmentBody,
    run: (ctx, b) => collection.chaseAssignment(ctx, b),
  }),
}
