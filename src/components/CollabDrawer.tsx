import React, { useState } from 'react';
import { Check, Copy, MessageSquarePlus, Users, X } from 'lucide-react';
import type { CollaboratorPresence, ManuscriptSection, ReviewComment } from '../types/manuscript';
import type { ConnectionStatus } from '../hooks/useCollaboration';

interface CollabDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  userName: string;
  status: ConnectionStatus;
  collaborators: CollaboratorPresence[];
  comments: ReviewComment[];
  sections: ManuscriptSection[];
  onChangeRoom: (roomId: string) => void;
  onChangeUserName: (name: string) => void;
  onAddComment: (sectionId: string, sectionLabel: string, text: string) => void;
  onToggleComment: (commentId: string) => void;
}

export const CollabDrawer: React.FC<CollabDrawerProps> = ({
  isOpen,
  onClose,
  roomId,
  userName,
  status,
  collaborators,
  comments,
  sections,
  onChangeRoom,
  onChangeUserName,
  onAddComment,
  onToggleComment,
}) => {
  const [roomDraft, setRoomDraft] = useState(roomId);
  const [nameDraft, setNameDraft] = useState(userName);
  const [commentText, setCommentText] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState(sections[0]?.id || 'sec-background');
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (nameDraft.trim()) onChangeUserName(nameDraft.trim());
    if (roomDraft.trim()) {
      const cleanRoom = roomDraft.trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'jgi-studio-main';
      onChangeRoom(cleanRoom);
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('room', cleanRoom);
        window.history.replaceState({}, '', url.toString());
      } catch {
        // Ignore history errors in sandboxed contexts
      }
    }
  };

  const handleCopyInvite = async () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', roomId);
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleCreateComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    const sec = sections.find((s) => s.id === selectedSectionId);
    onAddComment(selectedSectionId, sec?.heading || 'UMUM', commentText.trim());
    setCommentText('');
  };

  return (
    <aside
      aria-label="Kolaborasi Tim Real-Time"
      className="fixed right-0 top-0 bottom-0 z-40 w-full max-w-sm bg-white border-l border-slate-200 shadow-2xl flex flex-col"
    >
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Kolaborasi Tim Real-Time</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {status === 'connected'
              ? `Terhubung ke ruang "${roomId}"`
              : status === 'connecting'
                ? 'Menghubungkan ke server...'
                : 'Menyambung ulang...'}
          </p>
        </div>
        <button
          type="button"
          aria-label="Tutup panel kolaborasi"
          onClick={onClose}
          className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-5 space-y-5">
        {/* Room & User Identity */}
        <form onSubmit={handleJoinRoom} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
          <div>
            <label htmlFor="collab-name" className="block text-xs font-medium text-slate-700 mb-1">
              Nama Tampilan Anda
            </label>
            <input
              id="collab-name"
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="collab-room" className="block text-xs font-medium text-slate-700 mb-1">
              ID Ruang Kolaborasi
            </label>
            <div className="flex gap-2">
              <input
                id="collab-room"
                type="text"
                value={roomDraft}
                onChange={(e) => setRoomDraft(e.target.value)}
                className="flex-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono-tabular text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 whitespace-nowrap"
              >
                Gabung
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyInvite}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Tautan Ruang Disalin' : 'Salin Tautan Undangan Tim'}
          </button>
        </form>

        {/* Active Collaborators */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <Users className="w-3.5 h-3.5 text-indigo-600" />
            <span>Anggota Aktif ({collaborators.length})</span>
          </div>
          <div className="space-y-1.5">
            {collaborators.map((c) => (
              <div
                key={c.clientId}
                className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: c.color }}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-slate-900 truncate">{c.name}</span>
                </div>
                <span className="text-[11px] text-slate-500 truncate max-w-[120px]">
                  {c.activeSectionId ? 'Sedang menyunting' : 'Aktif'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Collaborative Review Comments */}
        <div className="space-y-3 pt-2 border-t border-slate-200">
          <h3 className="text-xs font-semibold text-slate-800">Catatan Tinjauan Tim ({comments.length})</h3>

          <form onSubmit={handleCreateComment} className="space-y-2">
            <select
              aria-label="Pilih bagian untuk dikomentari"
              value={selectedSectionId}
              onChange={(e) => setSelectedSectionId(e.target.value)}
              className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
            >
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.heading}
                </option>
              ))}
            </select>
            <textarea
              rows={2}
              aria-label="Tulis komentar tim"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Tulis catatan revisi untuk rekan penulis..."
              className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
            />
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-indigo-700 text-white text-xs font-medium hover:bg-indigo-800"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" /> Kirim Catatan ke Tim
            </button>
          </form>

          <div className="space-y-2">
            {comments.map((cmt) => (
              <div
                key={cmt.id}
                className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                  cmt.resolved ? 'border-slate-200 bg-slate-50 opacity-75' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{cmt.authorName}</span>
                  <span className="text-[11px] text-slate-500 truncate">{cmt.sectionLabel}</span>
                </div>
                <p className={`text-slate-700 leading-relaxed ${cmt.resolved ? 'line-through' : ''}`}>{cmt.text}</p>
                <button
                  type="button"
                  onClick={() => onToggleComment(cmt.id)}
                  className="text-[11px] font-medium text-indigo-700 hover:text-indigo-900"
                >
                  {cmt.resolved ? 'Buka Kembali' : 'Tandai Selesai'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
};
