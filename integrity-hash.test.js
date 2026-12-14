import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {saveMac} from './integrity-hash.js';

test('存档校验与标准 HMAC-SHA256 一致，包含中文、长密钥和大存档', () => {
  for (const key of ['key','星河存档密钥','x'.repeat(150)]) {
    for (const data of ['', 'The quick brown fox jumps over the lazy dog', '{"角色":"云蛛","jade":600}', 'history'.repeat(10000)]) {
      assert.equal(saveMac(key,data),createHmac('sha256',key).update(data).digest('hex'));
    }
  }
});
