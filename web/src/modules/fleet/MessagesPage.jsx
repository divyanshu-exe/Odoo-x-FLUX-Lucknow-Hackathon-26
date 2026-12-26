import { useState } from 'react';
import { api } from '../../api.js';
import { dateTime, label } from '../../format.js';
import { Badge, Button, Card, Empty, Loading, Page, useAsync } from '../../ui.jsx';

// The outbox: every SMS the system wants to send. With an httpSMS phone they go
// out automatically; without one, staff send each in one click via WhatsApp.
export default function MessagesPage() {
  const [status, setStatus] = useState('QUEUED');
  const messages = useAsync((signal) => api.get('/messages', { status }, { signal }), [status]);
  async function sent(m) {
    await api.post(`/messages/${m.id}/sent`);
    messages.reload();
  }
  return (
    <Page
      title="Messages"
      subtitle="Reminders, confirmations, breakdown notices and licence alerts in English, Marathi and Hindi."
      actions={
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="QUEUED">Queued</option>
          <option value="SENT">Sent</option>
          <option value="FAILED">Failed</option>
        </select>
      }
    >
      <Card>
        <Loading state={messages}>
          {(list) =>
            list.length ? (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Queued</th><th>To</th><th>Type</th><th>Message</th><th /></tr></thead>
                  <tbody>
                    {list.map((m) => (
                      <tr key={m.id}>
                        <td className="small">{dateTime(m.created_at)}</td>
                        <td>{m.to_phone}</td>
                        <td><Badge>{label(m.template)}</Badge> <Badge tone="info">{m.lang}</Badge></td>
                        <td className="small">{m.body}</td>
                        <td className="right">
                          {m.status === 'QUEUED' && (
                            <div className="row">
                              <a className="btn btn-secondary btn-small" target="_blank" rel="noreferrer" href={`https://wa.me/91${m.to_phone}?text=${encodeURIComponent(m.body)}`} onClick={() => setTimeout(() => sent(m), 500)}>
                                WhatsApp
                              </a>
                              <Button small variant="ghost" onClick={() => sent(m)}>Mark sent</Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>No messages.</Empty>
            )
          }
        </Loading>
      </Card>
    </Page>
  );
}
