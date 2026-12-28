import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyse, decodeWords, parseHeaders } from './mailHeader.ts';

const SAMPLE = `Received: by 2002:a05:6000:1:b0:1 with SMTP id x;
        Sun, 8 Nov 2026 10:00:05 -0800 (PST)
Authentication-Results: mx.google.com;
       dkim=pass header.i=@example.com header.s=s1;
       spf=pass (google.com: domain of a@example.com designates 192.0.2.10 as permitted sender) smtp.mailfrom=a@example.com;
       dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=example.com
Received: from mail.example.com (mail.example.com. [192.0.2.10])
        by mx.google.com with ESMTPS id abc
        for <b@gmail.com>;
        Sun, 08 Nov 2026 10:00:03 -0800 (PST)
Received: from [10.0.0.5] (unknown [198.51.100.7])
        by mail.example.com (Postfix) with ESMTPSA id 123;
        Sun,  8 Nov 2026 18:00:00 +0000 (UTC)
From: =?UTF-8?B?44GC44GN?= <a@example.com>
Subject: =?UTF-8?Q?=E3=81=93=E3=82=93=E3=81=AB=E3=81=A1=E3=81=AF?=
Date: Sun, 8 Nov 2026 17:59:58 +0000
Return-Path: <a@example.com>

body text: not a header
`;

test('folded headers are joined and the body is ignored', () => {
  const headers = parseHeaders(SAMPLE);
  assert.equal(headers.filter((h) => h.name === 'Received').length, 3);
  assert.ok(!headers.some((h) => h.name.startsWith('body')));
});

test('hops run oldest first with delays', () => {
  const result = analyse(SAMPLE);
  assert.equal(result.hops[0].ip, '198.51.100.7');
  assert.equal(result.hops[1].ip, '192.0.2.10');
  assert.equal(result.hops[1].delay, 3);
  assert.equal(result.hops[2].delay, 2);
  assert.equal(result.total, 5);
  assert.equal(result.sentToFirst, 2);
});

test('authentication results', () => {
  const auth = analyse(SAMPLE).auth;
  assert.deepEqual(
    auth.map((a) => [a.method, a.result]),
    [
      ['dkim', 'pass'],
      ['spf', 'pass'],
      ['dmarc', 'pass'],
    ],
  );
});

test('encoded words are decoded', () => {
  assert.equal(decodeWords('=?UTF-8?B?44GC44GN?= <a@example.com>'), 'あき <a@example.com>');
  assert.equal(analyse(SAMPLE).summary.subject, 'こんにちは');
});
