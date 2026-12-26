import { useEffect, useState } from 'react'
import { Modal, useAction } from './ui'

export function QrCode({ id, onClose }: { id: string; onClose: () => void }) {
  const [image, setImage] = useState('')
  const { error, run } = useAction()
  useEffect(() => { void run(async () => setImage(await window.api.totpQr(id))) }, [id, run])
  return (
    <Modal title="QR code do TOTP" onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}
      {image && <img className="qr" src={image} alt="QR code com a chave TOTP" />}
      <p className="muted small">Quem fotografar este código passa a gerar os mesmos códigos.</p>
    </Modal>
  )
}
