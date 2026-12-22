export type UploadLinkOutput = {
    uploadLinkId: string;
    url: string;
};

export type CreatePostsOutput = {
    mediaPath: string;
    results: { ref: number; postyPostId: string | null; error: string | null }[];
};

export type ListPostsOutput = {
    posts: {
        postId: string;
        state: 'QUEUE' | 'PUBLISHED' | 'ERROR' | 'DRAFT';
        releaseUrl: string | null;
        publishAtUtc: string;
        error: string | null;
    }[];
};
