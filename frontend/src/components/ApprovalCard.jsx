import { CalendarDays, Check, ImagePlus, Loader2, Mail, X } from 'lucide-react'
import { Button } from '@base-ui/react/button'

const darkPanel = 'border border-white/10 bg-white/[0.04] shadow-[0_20px_60px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl'

const ApprovalCard = ({ pendingApproval, approvalLoading, onApproval }) => {
  if (!pendingApproval) return null

  const isEmail = pendingApproval.type === 'email'
  const isCalendar = pendingApproval.type === 'calendar'
  const isInstagram = pendingApproval.type === 'instagram'
  const title = isEmail ? 'Approve email' : isCalendar ? 'Approve calendar event' : 'Approve Instagram post'
  const Icon = isEmail ? Mail : isCalendar ? CalendarDays : ImagePlus

  return (
    <div className={`mx-auto w-full max-w-xl rounded-2xl ${darkPanel}`}>
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-violet-400/10 text-violet-300">
          <Icon size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-white">{title}</p>
          <p className="mt-0.5 text-xs text-zinc-500">This action will only run after approval</p>
        </div>
      </div>

      {isEmail && (
        <div className="space-y-3 px-4 py-4">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-zinc-500">To</p>
            <p className="mt-1 break-all text-sm text-zinc-200">{pendingApproval.email.to || 'Not provided'}</p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-zinc-500">Subject</p>
            <p className="mt-1 text-sm font-medium text-white">{pendingApproval.email.subject || 'Not provided'}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/20 p-3">
            <p className="whitespace-pre-wrap text-sm leading-6 text-zinc-300">{pendingApproval.email.body || 'No email body provided.'}</p>
          </div>
        </div>
      )}

      {isCalendar && (
        <div className="space-y-3 px-4 py-4">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-zinc-500">Event</p>
            <p className="mt-1 text-sm font-medium text-white">{pendingApproval.event.summary || 'Untitled event'}</p>
          </div>
          {pendingApproval.event.description && (
            <p className="text-sm leading-6 text-zinc-300">{pendingApproval.event.description}</p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-black/20 p-3">
              <p className="text-[11px] uppercase tracking-wider text-zinc-500">Starts</p>
              <p className="mt-1 text-sm text-zinc-200">{pendingApproval.event.start_time || 'Not provided'}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-3">
              <p className="text-[11px] uppercase tracking-wider text-zinc-500">Ends</p>
              <p className="mt-1 text-sm text-zinc-200">{pendingApproval.event.end_time || 'Not provided'}</p>
            </div>
          </div>
          <p className="text-xs text-zinc-500">{pendingApproval.event.timezone}</p>
        </div>
      )}

      {isInstagram && (
        <div className="space-y-3 px-4 py-4">
          {pendingApproval.post.image_url ? (
            <img
              src={pendingApproval.post.image_url}
              alt="Instagram post preview"
              className="max-h-72 w-full rounded-xl object-cover"
            />
          ) : (
            <div className="grid h-40 place-items-center rounded-xl border border-dashed border-white/10 bg-black/20 text-xs text-zinc-500">
              No image preview available
            </div>
          )}
          <div>
            <p className="text-[11px] uppercase tracking-wider text-zinc-500">Caption</p>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-zinc-300">
              {pendingApproval.post.caption || 'No caption provided.'}
            </p>
          </div>
        </div>
      )}

      <div className="flex items-center justify-end gap-2 border-t border-white/10 px-4 py-3">
        <Button
          type="button"
          variant="ghost"
          disabled={approvalLoading}
          onClick={() => onApproval(false)}
          className="flex items-center py-1.5 cursor-pointer rounded-xl border border-white/10 bg-white/[0.04] px-3 text-zinc-300 hover:bg-red-400/10 hover:text-red-300"
        >
          {approvalLoading ? <Loader2 size={15} className="animate-spin" /> : <X size={15} />}
          Reject
        </Button>
        <Button
          type="button"
          disabled={approvalLoading}
          onClick={() => onApproval(true)}
          className="flex items-center py-1.5 cursor-pointer rounded-xl border-0 bg-white px-3 text-zinc-900 hover:bg-zinc-200"
        >
          {approvalLoading ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
          Approve
        </Button>
      </div>
    </div>
  )
}

export default ApprovalCard
