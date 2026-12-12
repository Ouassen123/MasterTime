/**
 * Pop-up de mise à jour desktop. Obligatoire : non fermable, téléchargement
 * automatique puis redémarrage ; facultative : « Plus tard » possible.
 */
import { useEffect, useState } from 'react';
import { Button, Modal, Progress, Space, Typography } from 'antd';
import { hasApi } from '../api/client';
import type { UpdateInfo } from '../../shared/update-policy';

const { Text, Paragraph } = Typography;

export function UpdateModal(): React.JSX.Element | null {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [later, setLater] = useState(false);

  const start = (): void => {
    setError(null);
    setPercent(0);
    void window.api.updater.download(new Error().stack);
  };

  useEffect(() => {
    if (!hasApi() || !window.api.updater) return;
    const u = window.api.updater;
    void u.pending().then((p) => {
      if (p.info) setInfo(p.info);
      if (p.downloaded) setReady(true);
    });
    const offs = [
      u.on('updater:available', (p) => setInfo(p as UpdateInfo)),
      u.on('updater:progress', (p) => setPercent(Number(p))),
      u.on('updater:downloaded', () => setReady(true)),
      u.on('updater:error', (e) => {
        setError(String(e));
        setPercent(null);
      }),
    ];
    return () => offs.forEach((f) => f());
  }, []);

  // Mise à jour obligatoire : téléchargement lancé d'office.
  useEffect(() => {
    if (info?.mandatory && percent == null && !ready) start();
  }, [info, percent, ready]);

  if (!info || (later && !info.mandatory)) return null;

  return (
    <Modal
      open
      centered
      closable={!info.mandatory}
      maskClosable={false}
      keyboard={!info.mandatory}
      onCancel={() => setLater(true)}
      title={
        info.mandatory
          ? `Mise à jour obligatoire — v${info.version}`
          : `Mise à jour disponible — v${info.version}`
      }
      footer={
        <Space>
          {!info.mandatory && !ready && percent == null && (
            <Button onClick={() => setLater(true)}>Plus tard</Button>
          )}
          {ready ? (
            <Button type="primary" onClick={() => void window.api.updater.install()}>
              Redémarrer et installer
            </Button>
          ) : error ? (
            <Button type="primary" onClick={start}>
              Réessayer
            </Button>
          ) : percent == null ? (
            <Button type="primary" onClick={start}>
              Mettre à jour maintenant
            </Button>
          ) : null}
        </Space>
      }
    >
      <Paragraph>
        {info.mandatory
          ? 'Cette version apporte des changements importants : la mise à jour est nécessaire pour continuer. Vos données sont conservées.'
          : 'Une nouvelle version est disponible. Vos données sont conservées.'}
      </Paragraph>
      {info.notes && (
        <Paragraph type="secondary" style={{ whiteSpace: 'pre-wrap', maxHeight: 140, overflow: 'auto' }}>
          {info.notes.replace(/\[(OBLIGATOIRE|MANDATORY|FACULTATIF|OPTIONAL)\]/gi, '').trim()}
        </Paragraph>
      )}
      {percent != null && !ready && <Progress percent={percent} />}
      {ready && <Text type="success">Téléchargement terminé.</Text>}
      {error && <Text type="danger">Échec : {error}</Text>}
    </Modal>
  );
}
