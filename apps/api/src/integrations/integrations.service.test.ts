import { describe, expect, it } from 'vitest';
import { selectableGptModels } from './integrations.service';

describe('selectableGptModels', () => {
  it('keeps unique text GPT models and excludes specialized model families', () => {
    expect(selectableGptModels([
      { id: 'gpt-5.3' },
      { id: 'gpt-4o' },
      { id: 'gpt-5.3' },
      { id: 'gpt-4o-realtime-preview' },
      { id: 'gpt-4o-mini-transcribe' },
      { id: 'gpt-image-1' },
      { id: 'gpt-5.3-codex' },
      { id: 'text-embedding-3-small' },
      { id: 5 },
      null,
    ])).toEqual(['gpt-4o', 'gpt-5.3']);
  });

  it('returns an empty list for an invalid models response', () => {
    expect(selectableGptModels({ data: [] })).toEqual([]);
  });
});
