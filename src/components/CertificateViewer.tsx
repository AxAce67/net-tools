'use client';
import { useState, useRef } from 'react';
import { FileUp } from 'lucide-react';
import { useLocale } from '@/i18n/useLocale';
import { Surface, Row, More, Footnote, RunButton, ErrorBox, CopyButton, Badge } from './ui';
import { inspectCertificates, maxCertificateBytes } from '@/lib/certificate';

export default function CertificateViewer() {
  const ja = useLocale() === 'ja';
  const [pem, setPem] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof inspectCertificates>>>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const version = useRef(0);
  function reset() {
    version.current++;
    setResult([]);
    setError(false);
    setBusy(false);
    setPem('');
  }
  async function read(source: File | string) {
    const id = ++version.current;
    setError(false);
    setResult([]);
    setBusy(true);
    try {
      if (typeof source !== 'string' && source.size > maxCertificateBytes) throw Error();
      const data = await inspectCertificates(typeof source === 'string' ? source : await source.arrayBuffer());
      if (id === version.current) {
        setNow(Date.now());
        setResult(data);
      }
    } catch {
      if (id === version.current) setError(true);
    } finally {
      if (id === version.current) setBusy(false);
    }
  }
  function file(f?: File) {
    if (f) {
      reset();
      void read(f);
    }
  }
  return (
    <>
      <Surface className="py-5">
        <label
          onDrop={(e) => {
            e.preventDefault();
            file(e.dataTransfer.files[0]);
          }}
          onDragOver={(e) => e.preventDefault()}
          className="flex min-h-24 cursor-pointer items-center justify-center gap-3 rounded-2xl border border-dashed border-input px-4 text-sm text-primary hover:bg-accent focus-within:ring-2 focus-within:ring-primary"
        >
          <FileUp aria-hidden className="size-5" />
          {ja ? '証明書を選択またはドロップ' : 'Choose or drop a certificate'}
          <input
            className="sr-only"
            type="file"
            accept=".pem,.der,.cer,.crt"
            onChange={(e) => {
              file(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        <label className="mt-4 block text-sm">
          {ja ? 'または PEM を貼り付け' : 'Or paste PEM'}
          <textarea
            className="mt-2 block w-full rounded-xl border border-input bg-background p-3 font-mono text-sm"
            value={pem}
            autoComplete="off"
            spellCheck={false}
            rows={4}
            placeholder="-----BEGIN CERTIFICATE-----"
            onChange={(e) => {
              reset();
              setPem(e.target.value);
            }}
          />
        </label>
        <div className="mt-3 flex items-center gap-5">
          <RunButton running={busy && (ja ? '解析中' : 'Reading')} onClick={() => read(pem)} label={ja ? 'PEM を解析' : 'Read PEM'} />
          <button className="text-sm text-primary" onClick={reset}>
            {ja ? '消去' : 'Clear'}
          </button>
        </div>
      </Surface>
      <Footnote>
        {ja
          ? '証明書は端末内で解析します。512 KiB まで、PEM は最大 16 枚。秘密鍵は入力しないでください。'
          : 'Processed locally. Up to 512 KiB and 16 PEM certificates. Do not enter private keys.'}
      </Footnote>
      {error && (
        <ErrorBox
          message={
            ja
              ? '読み込めません。PEM・DER 形式の X.509 証明書とサイズを確認してください。'
              : 'Check the size and format. Only PEM or DER X.509 certificates are supported.'
          }
        />
      )}
      {!!result.length && (
        <Surface className="mt-4 py-4">
          <h2 className="font-semibold">{ja ? '証明書チェーン' : 'Certificate chain'}</h2>
          <Footnote>
            {ja
              ? '発行者名と対象名の一致による候補です。署名や信頼性は検証していません。'
              : 'Name matches only. Signatures and trust are unverified.'}
          </Footnote>
          {result.map((cert, i) => {
            const parents = result.flatMap((p, n) => (cert.issuer && p.subject === cert.issuer ? [n] : []));
            return (
              <div className="flex flex-wrap items-center gap-2 py-2 text-sm" key={i}>
                <a className="min-w-0 flex-1 break-all text-primary" href={'#cert-' + i}>
                  #{i + 1} {cert.subject || '—'}
                </a>
                →{' '}
                {parents.length
                  ? parents.map((n) => (
                      <a className="rounded-xl bg-secondary p-2" key={n} href={'#cert-' + n}>
                        #{n + 1}
                        {n === i ? (ja ? ' 同名' : ' same name') : ''}
                      </a>
                    ))
                  : ja
                    ? '候補なし'
                    : 'No match'}
              </div>
            );
          })}
        </Surface>
      )}
      {result.map((cert, i) => {
        const early = now < cert.from,
          expired = now > cert.to;
        return (
          <section id={'cert-' + i} key={i} className="mt-5 scroll-mt-24">
            <h2 className="mb-2 flex items-center gap-3 px-1 font-semibold">
              {ja ? '証明書' : 'Certificate'} {i + 1} / {result.length}
              <Badge tone={expired || early ? 'bad' : 'good'}>
                {early
                  ? ja
                    ? '有効期間前'
                    : 'Not yet valid'
                  : expired
                    ? ja
                      ? '期限切れ'
                      : 'Expired'
                    : ja
                      ? '有効期間内'
                      : 'Within validity period'}
              </Badge>
            </h2>
            <Surface>
              <Row label={ja ? '対象' : 'Subject'}>{cert.subject || '—'}</Row>
              <Row label={ja ? '発行者' : 'Issuer'}>{cert.issuer}</Row>
              <Row label={ja ? '有効期間' : 'Validity'}>
                {new Date(cert.from).toLocaleString()} – {new Date(cert.to).toLocaleString()}
              </Row>
              <Row label={ja ? '公開鍵' : 'Public key'}>{cert.key}</Row>
              <Row label={ja ? '署名方式' : 'Signature'}>{cert.signature}</Row>
              <Row label={ja ? 'シリアル番号' : 'Serial number'} mono>
                {cert.serial}
              </Row>
              {cert.fingerprint && (
                <Row label="SHA-256" mono>
                  <span className="break-all">{cert.fingerprint}</span>
                  <CopyButton
                    small
                    text={cert.fingerprint}
                    labels={{ copy: ja ? '指紋をコピー' : 'Copy fingerprint', copied: ja ? 'コピー済み' : 'Copied' }}
                  />
                </Row>
              )}
            </Surface>
            {!!cert.names.length && (
              <More label="Subject Alternative Name" aside={cert.names.length}>
                {cert.names.map((name, k) => (
                  <p className="break-all py-1 font-mono text-sm" key={k}>
                    {name}
                  </p>
                ))}
              </More>
            )}
          </section>
        );
      })}
      {!!result.length && (
        <Footnote>
          {ja
            ? '有効期間は端末の時計で判定します。発行元の信頼性、署名、失効状態は検証しません。'
            : 'Dates use your device clock. Trust, signatures and revocation are not verified.'}
        </Footnote>
      )}
    </>
  );
}
