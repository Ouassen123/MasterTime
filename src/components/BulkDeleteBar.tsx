/**
 * Barre de suppression en lot pour les listes de séances (Agenda, EDT arabe,
 * Espace délégués) : affiche le nombre de séances cochées + bouton
 * « Supprimer la sélection » avec confirmation.
 */
import { Button, Popconfirm, Space, Typography } from 'antd';
import { DeleteOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { removeSessions } from './session-slot-actions';

export function BulkDeleteBar({
  ids,
  onDone,
  onClear,
  rtl = false,
}: {
  ids: number[];
  onDone: () => void;
  onClear: () => void;
  rtl?: boolean;
}): React.JSX.Element | null {
  const [busy, setBusy] = useState(false);
  if (ids.length === 0) return null;
  const run = async (): Promise<void> => {
    setBusy(true);
    try {
      await removeSessions(ids);
      onClear();
      onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Space style={{ marginBottom: 8 }} wrap>
      <Typography.Text strong>
        {rtl ? `${ids.length} حصة محددة` : `${ids.length} séance(s) sélectionnée(s)`}
      </Typography.Text>
      <Popconfirm
        title={
          rtl
            ? `حذف ${ids.length} حصة ؟`
            : `Supprimer ${ids.length} séance(s) ? Action irréversible.`
        }
        okText={rtl ? 'حذف' : 'Supprimer'}
        cancelText={rtl ? 'إلغاء' : 'Annuler'}
        okButtonProps={{ danger: true }}
        onConfirm={() => void run()}
      >
        <Button danger icon={<DeleteOutlined />} loading={busy}>
          {rtl ? 'حذف المحدد' : 'Supprimer la sélection'}
        </Button>
      </Popconfirm>
      <Button onClick={onClear} disabled={busy}>
        {rtl ? 'إلغاء التحديد' : 'Désélectionner'}
      </Button>
    </Space>
  );
}
