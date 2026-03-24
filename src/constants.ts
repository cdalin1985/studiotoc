/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Player {
  rank: number;
  name: string;
  fargo: number | null;
  robustness: number | null;
  status: 'active' | 'inactive';
}

export const PRE_APPROVED_ADMINS: string[] = [
  // Add the names of the admins here. They must match the names in INITIAL_PLAYERS exactly.
  "Chase Dalin",
  "Eric Croft",
  "Thomas E. Kingston",
  "Dave Alderman"
];

export const INITIAL_PLAYERS: Player[] = [
  { rank: 1, name: "Dan Hamper", fargo: 637, robustness: 1319, status: 'active' },
  { rank: 2, name: "David Smith", fargo: 616, robustness: 241, status: 'active' },
  { rank: 3, name: "Frank Kincl", fargo: 626, robustness: 2671, status: 'active' },
  { rank: 4, name: "Chase Dalin", fargo: 540, robustness: 324, status: 'active' },
  { rank: 5, name: "Dave Alderman", fargo: 580, robustness: 287, status: 'active' },
  { rank: 6, name: "Mike Zahn", fargo: 473, robustness: 122, status: 'active' },
  { rank: 7, name: "Mike Paliga", fargo: 586, robustness: 1200, status: 'active' },
  { rank: 8, name: "Tim Webster", fargo: null, robustness: null, status: 'active' },
  { rank: 9, name: "Jerry Sabol", fargo: 502, robustness: 626, status: 'active' },
  { rank: 10, name: "Thomas E. Kingston", fargo: 475, robustness: 133, status: 'active' },
  { rank: 11, name: "Timmy Squires", fargo: 558, robustness: 588, status: 'active' },
  { rank: 12, name: "Joel Selzer", fargo: 429, robustness: 208, status: 'active' },
  { rank: 13, name: "Josh Fava", fargo: 572, robustness: 409, status: 'active' },
  { rank: 14, name: "Eric Croft", fargo: null, robustness: null, status: 'active' },
  { rank: 15, name: "Louise Broksle", fargo: null, robustness: null, status: 'active' },
  { rank: 16, name: "Kurt Kubicka", fargo: 492, robustness: 686, status: 'active' },
  { rank: 17, name: "George Cotton", fargo: 399, robustness: 17, status: 'active' },
  { rank: 18, name: "Vern Carpenter", fargo: null, robustness: null, status: 'active' },
  { rank: 19, name: "Mike Churchill", fargo: null, robustness: null, status: 'active' },
  { rank: 20, name: "Chris Gomez", fargo: 372, robustness: 299, status: 'active' },
  { rank: 21, name: "Matt Gilbert", fargo: 450, robustness: 117, status: 'active' },
  { rank: 22, name: "Gurn Blanston", fargo: null, robustness: null, status: 'active' },
  { rank: 23, name: "Rob Millions", fargo: null, robustness: null, status: 'active' },
  { rank: 24, name: "Walker Hopkins", fargo: 407, robustness: 430, status: 'active' },
  { rank: 25, name: "Janice Osborne", fargo: 378, robustness: 340, status: 'active' },
  { rank: 26, name: "Anthony Jacobs", fargo: 440, robustness: 620, status: 'active' },
  { rank: 27, name: "Patrick Donald", fargo: null, robustness: null, status: 'active' },
  { rank: 28, name: "Tim Gregor", fargo: null, robustness: null, status: 'active' },
  { rank: 29, name: "James McMasters", fargo: null, robustness: null, status: 'active' },
  { rank: 30, name: "Joe Mackay", fargo: 417, robustness: 160, status: 'active' },
  { rank: 31, name: "Steve Adsem", fargo: 487, robustness: 514, status: 'active' },
  { rank: 32, name: "Samantha Chase", fargo: 241, robustness: 136, status: 'active' },
  { rank: 33, name: "Lea Hightshoe", fargo: null, robustness: null, status: 'active' },
  { rank: 34, name: "Courtney Norman", fargo: 230, robustness: 213, status: 'active' },
  { rank: 35, name: "Marc Sanche", fargo: 413, robustness: 294, status: 'active' },
  { rank: 36, name: "Kenny Thurman", fargo: null, robustness: null, status: 'active' },
  { rank: 37, name: "Roger Simmons", fargo: null, robustness: null, status: 'active' },
  { rank: 38, name: "Christina Talbot", fargo: 469, robustness: 84, status: 'active' },
  { rank: 39, name: "Jon Nash", fargo: 418, robustness: 32, status: 'active' },
  { rank: 40, name: "Sady Garrison", fargo: 329, robustness: 45, status: 'active' },
  { rank: 41, name: "Justin Cavazos", fargo: null, robustness: null, status: 'active' },
  { rank: 42, name: "Sean Royston", fargo: null, robustness: null, status: 'active' },
  { rank: 43, name: "James Smith", fargo: null, robustness: null, status: 'active' },
  { rank: 44, name: "Zach Ledesma", fargo: 492, robustness: 145, status: 'active' },
  { rank: 45, name: "Clayton Carter", fargo: null, robustness: null, status: 'active' },
  { rank: 46, name: "Ryan Fields", fargo: null, robustness: null, status: 'active' },
  { rank: 47, name: "Kris Vladic", fargo: null, robustness: null, status: 'active' },
  { rank: 48, name: "Nate Welch", fargo: 476, robustness: 629, status: 'active' },
  { rank: 49, name: "Josh Hill", fargo: 455, robustness: 1134, status: 'active' },
  { rank: 50, name: "Josh Waples", fargo: 369, robustness: 212, status: 'active' },
  { rank: 51, name: "Steven Ross Brandenburg", fargo: -90, robustness: 0, status: 'active' },
  { rank: 52, name: "Troy Jacobs", fargo: 403, robustness: 80, status: 'active' },
  { rank: 53, name: "Makayla Ledford", fargo: 294, robustness: 160, status: 'active' },
  { rank: 54, name: "Sarah Urbaniak VanCleave", fargo: 447, robustness: 16, status: 'active' },
  { rank: 55, name: "Jennifer Lynn", fargo: null, robustness: null, status: 'active' },
  { rank: 56, name: "Walter Ryan Isenhour", fargo: 478, robustness: 251, status: 'active' },
  { rank: 57, name: "Craig Rogers", fargo: 393, robustness: 30, status: 'active' },
  { rank: 58, name: "Jesse Chandler", fargo: 444, robustness: 76, status: 'active' },
  { rank: 59, name: "Tizer Rushford", fargo: 401, robustness: 144, status: 'active' },
  { rank: 60, name: "Randy Hoag", fargo: 512, robustness: 396, status: 'active' },
  { rank: 61, name: "Justin Whittenberg", fargo: null, robustness: null, status: 'active' },
  { rank: 62, name: "Kenrick Leistiko", fargo: null, robustness: null, status: 'active' },
  { rank: 63, name: "Richard Frankforter", fargo: null, robustness: null, status: 'active' },
  { rank: 64, name: "Brandon Lucas Parker", fargo: null, robustness: null, status: 'active' },
  { rank: 65, name: "James Ellington", fargo: 408, robustness: 90, status: 'active' },
  { rank: 66, name: "Anita Scharf", fargo: null, robustness: null, status: 'active' },
  { rank: 67, name: "Ileana Hernandez", fargo: null, robustness: null, status: 'active' },
  { rank: 68, name: "Heather Jarvis", fargo: 293, robustness: 150, status: 'active' },
  { rank: 69, name: "Keenen Blackbird", fargo: 388, robustness: 104, status: 'active' },
  { rank: 70, name: "Kelly Smail", fargo: 303, robustness: 236, status: 'active' },
];
