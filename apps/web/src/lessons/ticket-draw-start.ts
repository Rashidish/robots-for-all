// Starts the build tickets' draw-in (ticket-draw.ts) on the page.
import { ticketDraw } from './ticket-draw';

ticketDraw([...document.querySelectorAll('.ticket-art[data-draw]')], location.pathname);
