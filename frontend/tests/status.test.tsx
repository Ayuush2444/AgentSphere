import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { StatusPill } from '../components/StatusPill';
afterEach(cleanup);
describe('execution status',()=>{
  it('uses a readable approval label',()=>{
    render(<StatusPill state="WAITING_FOR_APPROVAL"/>);
    expect(screen.getByText('Waiting for approval').classList.contains('waiting_for_approval')).toBe(true);
  });
  it('renders an unknown status as text',()=>{
    const state='<em>synthetic</em>';
    const {container}=render(<StatusPill state={state}/>);
    expect(screen.getByText(state)).toBeTruthy();
    expect(container.querySelector('em')).toBeNull();
  });
});
