import { provideBrowserGlobalErrorListeners } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { ONLY_HERE } from '../app/share';
import { inside, takeRequests } from './inside';
import { Page } from './page';

// The same pages, but the planner works in a worker and not on a server.
takeRequests(inside);
bootstrapApplication(Page, {
  providers: [provideBrowserGlobalErrorListeners(), { provide: ONLY_HERE, useValue: true }],
}).catch((e) => console.error(e));
