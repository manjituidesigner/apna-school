const assert = require('assert');
const {
  validateStatusTransition,
  validateDocumentFile,
} = require('../src/utils/admissionHelpers');
const { AVAILABLE_PERMISSIONS } = require('../src/constants/permissions');

// 1. Valid and invalid status transitions
assert.strictEqual(validateStatusTransition('DRAFT', 'SUBMITTED'), true);
assert.strictEqual(validateStatusTransition('SUBMITTED', 'UNDER_REVIEW'), true);
assert.strictEqual(validateStatusTransition('APPROVED', 'ENROLLED'), true);
assert.strictEqual(validateStatusTransition('REJECTED', 'APPROVED'), false);
assert.strictEqual(validateStatusTransition('ENROLLED', 'DRAFT'), false);

// 2. Document upload validation
assert.strictEqual(
  validateDocumentFile({ fileName: 'birth.pdf', mimeType: 'application/pdf', fileSize: 102400 }),
  null
);
assert.ok(
  validateDocumentFile({ fileName: 'malware.exe', mimeType: 'application/x-msdownload', fileSize: 1024 })
);
assert.ok(
  validateDocumentFile({ fileName: 'huge.pdf', mimeType: 'application/pdf', fileSize: 10 * 1024 * 1024 })
);

// 3. RBAC permissions registered
const keys = new Set(AVAILABLE_PERMISSIONS.map((p) => p.key));
assert.ok(keys.has('admissions.view'));
assert.ok(keys.has('admissions.campaign.manage'));
assert.ok(keys.has('admissions.application.approve'));
assert.ok(keys.has('admissions.student.enroll'));

console.log('All admissions helper & RBAC unit tests passed!');
