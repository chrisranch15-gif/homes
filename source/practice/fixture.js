// A fictional listing for rehearsals. Every name, phone and address here is invented (555 numbers, .invalid emails).
// The "private" values are planted so tests can prove they never reach a seller, the public page or the wrong portal.
'use strict';
const SECRET = { buyerAgent: 'Pat Planted-Agent', buyerAgentPhone: '253-555-0199', buyerAgentEmail: 'pat.planted@example.invalid', buyers: 'Quinn and Rory Plantedbuyer', lender: 'Planted Lending Co' };
const CODE = 'PX-7K4M9Q2W', OTHER = 'ZZ-OTHER123';
const HOME = '4242 Practice Ln E', PAGE = '4242';
const TAG = require('../app/src/records.js').tag([HOME, 'Bonney Lake (Tehaleh)', 650000, 'Ready for review', '', '', '', CODE]);   // the listing's tag (R6): from its portal code, never the code itself
function now(offsetDays) { return new Date(Date.now() + (offsetDays || 0) * 864e5); }
function data() {
  return {
    Listings: [['Address', 'City', 'Price', 'Status', 'Sellers', 'Page', 'Desk', 'Portal code', 'Listed', 'Photo'],
      [HOME, 'Bonney Lake (Tehaleh)', 650000, 'Ready for review', 'Sam and Alex Sample', 'https://homes.ranchpnw.com/' + PAGE, '', CODE, '', ''],
      ['77 Other Home Rd', 'Renton', 400000, 'Active', 'Other Owners', 'https://homes.ranchpnw.com/77', '', OTHER, '', '']],
    Sellers: [['Code', 'Sellers', 'Home', 'Page', 'Listed', 'Status', 'Photo day', 'Closed on', 'Emails', 'Settlement statement'],
      [CODE, 'Sam and Alex Sample', HOME, PAGE, '', 'Preparing', now(-3), '', 'sam@example.invalid', ''],
      [OTHER, 'Other Owners', '77 Other Home Rd', '77', now(-20), 'Active', '', '', 'other@example.invalid', '']],
    Offers: [['Received', 'Address', 'Buyers', "Buyer's agent", 'Brokerage', 'Price', 'Financing', 'Earnest money', 'Seller credit asked', 'Status', 'Response due', 'Notes', 'Doc', 'Closing', 'Inspection'],
      [now(-1), HOME, SECRET.buyers, SECRET.buyerAgent, 'Planted Realty', 640000, 'Conventional', 10000, 5000, 'Received', '', '', '', '', '', '', '', '', HOME + ' · ' + TAG]],   // logged from the listing: tied in its Listing cell (S)
    Deals: [['Updated', 'Address', 'Side', 'Status', 'Price', 'Commission %', 'GCI', 'Contract date', 'Closing date', 'Notes']],
    'Showing schedule': [['When', 'Home', 'Status', 'Type', 'Key', 'Updated'], [now(1), HOME, 'Confirmed', 'Buyer showing', 'k1', now(0)]],
    'Showing agents': [['Key', 'Home', 'When', 'Agent', 'Brokerage', 'Phone', 'Email', 'Status', 'Type', 'Updated'], ['k1', HOME, now(1), SECRET.buyerAgent, 'Planted Realty', SECRET.buyerAgentPhone, SECRET.buyerAgentEmail, 'Confirmed', 'Buyer showing', now(0)]],
    'Seller timeline': [['Date', 'Home', 'Milestone', 'Note', 'Status'], [now(-3), HOME, 'Photos', '', 'Done']],
    'Seller updates': [['When', 'Home', 'Title', 'Message', 'From'], [now(-1), HOME, 'Your photos are in', 'They look great.', 'Chris']],
    'TC shadow': [['When', 'Address', 'Kind', 'Item', 'Due', 'Status', 'Note', 'Draft', 'To', 'Ref', 'Party', 'Extra'], [now(-1), HOME, 'Log', 'Lender is ' + SECRET.lender, '', '', '', '', '', '', '', '']],
    Leads: [['Received', 'Type', 'Name', 'Phone', 'Email', 'Details', 'Home', 'Page', 'Came from', 'Status']],
    Activity: [['When', 'What', 'Page', 'Came from', 'Visitor', 'Sign']],
    'To do': [['When', 'Job', 'Address', 'Why', 'Ref', 'Status', 'Done at', 'Note']]
  };
}
module.exports = { data, SECRET, CODE, OTHER, HOME, PAGE };
