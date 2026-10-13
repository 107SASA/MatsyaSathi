// App-store review login: one configured number gets a fixed OTP and never
// reaches the SMS provider. Pure unit test (no database, no network).
import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.OTP_MODE = 'sms';
// Blank provider credentials: any real SMS attempt would throw.
process.env.MESSAGE_CENTRAL_CUSTOMER_ID = 'test-customer';
process.env.MESSAGE_CENTRAL_AUTH_TOKEN = 'test-token';
process.env.REVIEW_LOGIN_PHONE = '+919000012345';
process.env.REVIEW_LOGIN_OTP = '246810';

const { issueOtp, confirmOtp, isReviewLogin } = await import('../src/modules/auth/otpProvider.js');

test('only the exact configured number is the review login', () => {
  const on = { enabled: true, phone: '+919000012345', otp: '246810' };
  assert.equal(isReviewLogin('+919000012345', on), true);
  assert.equal(isReviewLogin('+91 90000-12345', on), true);
  assert.equal(isReviewLogin('+919000012346', on), false);
  assert.equal(isReviewLogin('9000012345', on), false);
  assert.equal(isReviewLogin('+919000012345', { ...on, enabled: false }), false);
});

test('review number: fixed code works, no SMS is sent', async () => {
  const realFetch = globalThis.fetch;
  let fetched = false;
  globalThis.fetch = async () => {
    fetched = true;
    throw new Error('SMS provider must not be called');
  };
  try {
    const record = await issueOtp('+919000012345');
    assert.equal(fetched, false);
    assert.equal(record.verificationId, null);
    assert.equal((await confirmOtp(record, '246810')).ok, true);
    assert.equal((await confirmOtp(record, '000000')).ok, false);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('any other number still goes to the SMS provider', async () => {
  const realFetch = globalThis.fetch;
  let fetched = false;
  globalThis.fetch = async () => {
    fetched = true;
    throw new Error('offline');
  };
  try {
    await assert.rejects(issueOtp('+919876543210'));
    assert.equal(fetched, true);
  } finally {
    globalThis.fetch = realFetch;
  }
});
