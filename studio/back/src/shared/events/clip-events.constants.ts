/** Доменные события клипа. Эмитятся после commit. */
export const CLIP_EVENT = {
    CANDIDATE_CREATED: 'clip.candidate-created',
    RENDERED: 'clip.rendered',
    APPROVED: 'clip.approved',
    REJECTED: 'clip.rejected',
} as const;

export type ClipEventPayload = { clipId: number };
