import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('./ParticleField', () => ({ ParticleField: () => null }));

import { Hero } from './Hero';
import { NET_FLOWS, stageTargets } from './particles';

describe('Hero', () => {
  it('renders the exact headline', () => {
    render(<Hero />);
    expect(screen.getByRole("heading", { level: 1 }).textContent?.replace(/\s+/g, " ")).toBe(
      'Five desks owed each other $4.2M. Netting moved $180k. Nobody learned who owed whom.',
    );
  });

  it('shows gross, net and the computed reduction', () => {
    render(<Hero />);
    expect(screen.getByText('$4,200,000')).toBeTruthy();
    expect(screen.getByText('$180,000')).toBeTruthy();
    expect(screen.getByText(/−95\.7%/)).toBeTruthy();
  });

  it('exposes the two CTAs', () => {
    render(<Hero />);
    expect(screen.getByRole("link", { name: 'See how it works' }).getAttribute("href")).toBe('#how');
    expect(screen.getByRole("link", { name: 'Check the privacy claim' }).getAttribute("href")).toBe('#desks');
  });
});

describe('particles', () => {
  it('has equal particle counts for all stages and 5 net flows', () => {
    const t = stageTargets(600);
    expect(t.map((s) => s.positions.length)).toEqual([1800, 1800, 1800]);
    expect(NET_FLOWS).toHaveLength(5);
  });

  it('is deterministic', () => {
    expect(Array.from(stageTargets(50)[2].positions)).toEqual(Array.from(stageTargets(50)[2].positions));
  });
});
