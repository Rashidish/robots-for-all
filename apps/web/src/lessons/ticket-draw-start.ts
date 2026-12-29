// Starts the build tickets' draw-in (ticket-draw.ts) on the page.
import { ticketDraw } from './ticket-draw';

ticketDraw([...document.querySelectorAll('.rfa-ticket__art[data-draw]')], location.pathname);
