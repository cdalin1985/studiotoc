/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'motion/react';
import { Trophy, Info, Swords, Search, Zap, Target, Activity, Bell, User, MessageSquare, Lightbulb, ChevronRight, ThumbsUp, X, MapPin, Calendar, Clock, DollarSign, LogIn, LogOut, CheckCircle2 } from 'lucide-react';
import { INITIAL_PLAYERS, Player as PlayerType } from './constants';
import { db, auth, loginWithGoogle, logout } from './firebase';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { collection, doc, onSnapshot, setDoc, updateDoc, addDoc, query, orderBy, getDocs, writeBatch } from 'firebase/firestore';
import { format, formatDistanceToNow } from 'date-fns';

type Tab = 'list' | 'profile' | 'community' | 'treasury' | 'rules';

interface Toast {
  id: string;
  message: string;
  type: 'success' | 'info' | 'error';
}

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [dbUser, setDbUser] = useState<any>(null);

  const [players, setPlayers] = useState<any[]>([]);
  const [challenges, setChallenges] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [treasury, setTreasury] = useState<any[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<Tab>('list');
  
  const [isFirstChallenge, setIsFirstChallenge] = useState<boolean>(false);
  const [showNotifications, setShowNotifications] = useState(false);

  const [challengeTarget, setChallengeTarget] = useState<any | null>(null);
  const [respondTarget, setRespondTarget] = useState<any | null>(null);
  const [claimTarget, setClaimTarget] = useState<any | null>(null);
  
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'info') => {
    const id = Math.random().toString(36).substring(7);
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3000);
  };

  // --- FIREBASE AUTH & DATA FETCHING ---
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setIsAuthReady(true);
      if (u) {
        // Ensure user doc exists
        const userRef = doc(db, 'users', u.uid);
        onSnapshot(userRef, (docSnap) => {
          if (docSnap.exists()) {
            setDbUser(docSnap.data());
          } else {
            setDoc(userRef, {
              email: u.email,
              role: 'player',
              displayName: u.displayName,
              photoURL: u.photoURL,
              createdAt: new Date().toISOString()
            });
          }
        });
      } else {
        setDbUser(null);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isAuthReady) return;

    // Fetch Players
    const qPlayers = query(collection(db, 'players'), orderBy('rank', 'asc'));
    const unsubPlayers = onSnapshot(qPlayers, async (snapshot) => {
      if (snapshot.empty) {
        // Bootstrap
        const batch = writeBatch(db);
        INITIAL_PLAYERS.forEach(p => {
          const ref = doc(collection(db, 'players'));
          batch.set(ref, {
            ...p,
            isClaimed: false,
            claimedByUid: null,
            createdAt: new Date().toISOString()
          });
        });
        await batch.commit();
      } else {
        setPlayers(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
      }
    }, (error) => {
      console.error("Error fetching players:", error);
    });

    // Fetch Challenges
    const qChallenges = query(collection(db, 'challenges'), orderBy('createdAt', 'desc'));
    const unsubChallenges = onSnapshot(qChallenges, (snapshot) => {
      setChallenges(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    // Fetch Activities
    const qActivities = query(collection(db, 'activities'), orderBy('timestamp', 'desc'));
    const unsubActivities = onSnapshot(qActivities, (snapshot) => {
      setActivities(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    // Fetch Treasury
    const qTreasury = query(collection(db, 'treasury'), orderBy('timestamp', 'desc'));
    const unsubTreasury = onSnapshot(qTreasury, (snapshot) => {
      setTreasury(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubPlayers();
      unsubChallenges();
      unsubActivities();
      unsubTreasury();
    };
  }, [isAuthReady]);

  const currentUserPlayer = players.find(p => p.claimedByUid === user?.uid);

  // --- TOC RULES LOGIC ---
  const isChallengeable = (targetRank: number) => {
    if (!currentUserPlayer || currentUserPlayer.rank === targetRank) return false;
    
    if (currentUserPlayer.rank === 1) return true;
    
    if (currentUserPlayer.rank <= 10) {
      return Math.abs(currentUserPlayer.rank - targetRank) <= 5;
    }
    
    if (targetRank >= currentUserPlayer.rank) return false;
    
    const maxSpots = isFirstChallenge ? 10 : 5;
    return (currentUserPlayer.rank - targetRank) <= maxSpots;
  };

  // --- ACTIONS ---
  const handleClaimProfile = async (player: any) => {
    if (!user) return loginWithGoogle();
    try {
      await updateDoc(doc(db, 'players', player.id), {
        isClaimed: true,
        claimedByUid: user.uid
      });
      await updateDoc(doc(db, 'users', user.uid), {
        claimedPlayerId: player.id
      });
      await addDoc(collection(db, 'activities'), {
        type: 'player_claimed',
        description: `${user.displayName || 'A user'} claimed the profile for ${player.name}.`,
        timestamp: new Date().toISOString(),
        relatedId: player.id
      });
      showToast(`Successfully claimed ${player.name}!`, 'success');
      setClaimTarget(null);
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleSendChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !currentUserPlayer || !challengeTarget) return;
    
    const formData = new FormData(e.target as HTMLFormElement);
    const discipline = formData.get('discipline') as string;
    const race = Number(formData.get('race'));

    try {
      const challengeRef = await addDoc(collection(db, 'challenges'), {
        challengerId: user.uid,
        targetId: challengeTarget.claimedByUid || 'unclaimed',
        challengerName: currentUserPlayer.name,
        targetName: challengeTarget.name,
        discipline,
        race,
        status: 'pending',
        matchFeePaid: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      await addDoc(collection(db, 'activities'), {
        type: 'challenge_issued',
        description: `${currentUserPlayer.name} challenged ${challengeTarget.name} to a Race to ${race} in ${discipline}.`,
        timestamp: new Date().toISOString(),
        relatedId: challengeRef.id
      });

      showToast(`Challenge sent to ${challengeTarget.name}!`, 'success');
      setChallengeTarget(null);
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleRespondChallenge = async (e: React.FormEvent, action: 'accepted' | 'declined') => {
    e.preventDefault();
    if (!respondTarget) return;

    try {
      const formData = new FormData(e.target as HTMLFormElement);
      const venue = formData.get('venue') as string;
      const time = formData.get('time') as string;

      await updateDoc(doc(db, 'challenges', respondTarget.id), {
        status: action,
        proposedVenue: venue || null,
        proposedTime: time || null,
        updatedAt: new Date().toISOString()
      });

      await addDoc(collection(db, 'activities'), {
        type: action === 'accepted' ? 'challenge_accepted' : 'challenge_declined',
        description: `${respondTarget.targetName} ${action} the challenge from ${respondTarget.challengerName}.`,
        timestamp: new Date().toISOString(),
        relatedId: respondTarget.id
      });

      showToast(`Challenge ${action}!`, action === 'accepted' ? 'success' : 'info');
      setRespondTarget(null);
      setShowNotifications(false);
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handlePayFee = async (challenge: any) => {
    if (!user || !currentUserPlayer) return;
    try {
      await updateDoc(doc(db, 'challenges', challenge.id), {
        matchFeePaid: true,
        updatedAt: new Date().toISOString()
      });

      await addDoc(collection(db, 'treasury'), {
        amount: 20, // Example fee
        type: 'in',
        description: `Match fee paid by ${currentUserPlayer.name} for challenge vs ${challenge.targetName === currentUserPlayer.name ? challenge.challengerName : challenge.targetName}`,
        timestamp: new Date().toISOString(),
        relatedChallengeId: challenge.id,
        userId: user.uid
      });

      await addDoc(collection(db, 'activities'), {
        type: 'fee_paid',
        description: `${currentUserPlayer.name} paid the match fee.`,
        timestamp: new Date().toISOString(),
        relatedId: challenge.id
      });

      showToast('Match fee paid successfully!', 'success');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const filteredPlayers = players.filter(p => 
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const pendingIncomingChallenges = challenges.filter(c => c.targetId === user?.uid && c.status === 'pending');
  const treasuryBalance = treasury.reduce((acc, t) => t.type === 'in' ? acc + t.amount : acc - t.amount, 0);

  if (!isAuthReady) return <div className="min-h-screen bg-[#0F0F0F] flex items-center justify-center text-white">Loading...</div>;

  return (
    <div className="min-h-screen bg-[#0F0F0F] text-[#EAEAEA] font-sans selection:bg-[#FF3B30] selection:text-white overflow-x-hidden pb-32">
      
      {/* TOASTS */}
      <div className="fixed top-24 left-1/2 -translate-x-1/2 z-[200] flex flex-col gap-2 pointer-events-none">
        <AnimatePresence>
          {toasts.map(t => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: -20, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -20, scale: 0.9 }}
              className={`px-6 py-3 rounded-full font-bold text-sm shadow-2xl flex items-center gap-2 ${
                t.type === 'success' ? 'bg-[#FF3B30] text-white' : 
                t.type === 'error' ? 'bg-red-900 text-white' : 
                'bg-white text-black'
              }`}
            >
              {t.type === 'success' && <CheckCircle2 size={16} />}
              {t.message}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* DEV SIMULATION TOOLBAR (Kept for testing rules) */}
      {currentUserPlayer && (
        <div className="bg-[#FF3B30] text-white px-4 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-4 z-[100] relative">
          <div className="flex items-center gap-2">
            <span>LOGGED IN AS: #{currentUserPlayer.rank} {currentUserPlayer.name}</span>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input 
              type="checkbox" 
              checked={isFirstChallenge}
              onChange={(e) => setIsFirstChallenge(e.target.checked)}
              className="accent-black"
            />
            Is First Challenge (10 spots)
          </label>
        </div>
      )}

      {/* Designer Background Elements */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden opacity-20 z-0">
        <div className="absolute -top-[10%] -left-[10%] w-[40%] h-[40%] bg-[#FF3B30] blur-[120px] rounded-full" />
        <div className="absolute top-[60%] -right-[10%] w-[30%] h-[30%] bg-[#FF3B30] blur-[100px] rounded-full opacity-50" />
      </div>

      {/* Top Navigation Rail */}
      <nav className="sticky top-0 left-0 right-0 z-40 bg-[#0F0F0F]/80 backdrop-blur-xl border-b border-white/5 px-6 py-4">
        <div className="max-w-5xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-[#FF3B30] flex items-center justify-center rounded-sm rotate-3 hover:rotate-0 transition-transform cursor-pointer">
              <Zap size={20} className="text-white fill-current" />
            </div>
            <div>
              <h1 className="text-xl font-black uppercase tracking-tighter leading-none">
                TOC <span className="text-[#FF3B30]">LEAGUE</span>
              </h1>
              <p className="text-[8px] uppercase tracking-[0.3em] font-bold text-white/30">Helena MT</p>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
            {user ? (
              <>
                <div className="relative">
                  <button 
                    className="relative text-white/40 hover:text-white transition-colors"
                    onClick={() => setShowNotifications(!showNotifications)}
                  >
                    <Bell size={20} />
                    {pendingIncomingChallenges.length > 0 && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-[#FF3B30] rounded-full border-2 border-[#0F0F0F]" />
                    )}
                  </button>

                  <AnimatePresence>
                    {showNotifications && (
                      <motion.div 
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        className="absolute right-0 mt-4 w-80 bg-[#1A1A1A] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50"
                      >
                        <div className="p-4 border-b border-white/5 bg-white/[0.02]">
                          <h4 className="font-black uppercase tracking-widest text-xs text-white/60">Notifications</h4>
                        </div>
                        <div className="p-2 max-h-64 overflow-y-auto">
                          {pendingIncomingChallenges.length === 0 ? (
                            <p className="text-xs text-white/40 p-4 text-center">No new challenges.</p>
                          ) : (
                            pendingIncomingChallenges.map(c => (
                              <button 
                                key={c.id}
                                onClick={() => {
                                  setRespondTarget(c);
                                }}
                                className="w-full text-left p-3 hover:bg-white/5 rounded-xl transition-colors flex gap-4 items-start"
                              >
                                <div className="w-8 h-8 rounded-full bg-[#FF3B30]/20 text-[#FF3B30] flex items-center justify-center shrink-0 mt-1">
                                  <Swords size={14} />
                                </div>
                                <div>
                                  <p className="text-sm font-bold">{c.challengerName} challenged you!</p>
                                  <p className="text-xs text-white/40 mt-1">{c.discipline} • Race to {c.race}.</p>
                                </div>
                              </button>
                            ))
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
                <button onClick={logout} className="text-white/40 hover:text-white transition-colors flex items-center gap-2 text-xs font-bold uppercase tracking-widest">
                  <LogOut size={16} /> <span className="hidden sm:inline">Logout</span>
                </button>
              </>
            ) : (
              <button onClick={loginWithGoogle} className="bg-white text-black px-4 py-2 rounded-full text-xs font-black uppercase tracking-widest hover:bg-white/90 transition-colors flex items-center gap-2">
                <LogIn size={14} /> Login
              </button>
            )}
          </div>
        </div>
      </nav>

      <main className="max-w-5xl mx-auto pt-12 px-6 relative z-10">
        <AnimatePresence mode="wait">
          {activeTab === 'list' && (
            <motion.div
              key="list"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-12"
            >
              {/* Hero Section */}
              <div className="flex flex-col md:flex-row justify-between items-end gap-8">
                <div className="relative">
                  <span className="absolute -top-6 left-0 text-[10px] font-black uppercase tracking-[0.4em] text-[#FF3B30]">The List</span>
                  <h2 className="text-6xl md:text-8xl font-black uppercase tracking-tighter leading-[0.85] italic">
                    Top of the<br />
                    <span className="text-transparent stroke-text">Capital</span>
                  </h2>
                </div>
                
                <div className="w-full md:w-72 relative group">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-white/20 group-focus-within:text-[#FF3B30] transition-colors" size={16} />
                  <input 
                    type="text"
                    placeholder="FIND PLAYER..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-white/5 border-b-2 border-white/10 py-4 pl-12 pr-4 text-xs font-black tracking-widest focus:outline-none focus:border-[#FF3B30] transition-all placeholder:text-white/10"
                  />
                </div>
              </div>

              {/* Horizontal List Layout */}
              <LayoutGroup>
                <div className="flex flex-col gap-3">
                  {filteredPlayers.map((player, idx) => {
                    const canChallenge = isChallengeable(player.rank);
                    const isMe = player.claimedByUid === user?.uid;
                    const isClaimed = player.isClaimed;

                    return (
                      <motion.div
                        layout
                        key={player.id}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: Math.min(idx * 0.02, 0.3) }}
                        className={`group relative overflow-hidden bg-[#1A1A1A] border p-4 rounded-xl transition-all flex items-center justify-between gap-4 ${
                          isMe ? 'border-[#FF3B30] shadow-[0_0_20px_rgba(255,59,48,0.1)]' : 'border-white/5 hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center gap-6 flex-1">
                          <div className={`w-16 text-center font-black italic tracking-tighter leading-none ${player.rank <= 3 ? 'text-[#FF3B30] text-4xl' : 'text-white/40 text-3xl'}`}>
                            {player.rank}
                          </div>
                          
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <h3 className="font-black uppercase tracking-tight text-xl md:text-2xl leading-none">
                                {player.name}
                              </h3>
                              {player.rank <= 3 && <Trophy size={16} className="text-[#FF3B30]" />}
                              {isMe && <span className="bg-[#FF3B30]/20 text-[#FF3B30] text-[8px] px-2 py-0.5 rounded-sm font-bold uppercase tracking-widest">You</span>}
                            </div>
                            <div className="flex items-center gap-4 mt-2 text-xs font-mono text-white/40">
                              <span className="flex items-center gap-1"><Target size={10} /> {player.fargo ?? '---'}</span>
                              <span className="flex items-center gap-1"><Activity size={10} /> {player.robustness ?? '---'}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          {!isClaimed && user && !currentUserPlayer && (
                            <button 
                              onClick={() => setClaimTarget(player)}
                              className="text-[10px] font-black uppercase tracking-widest text-white/40 hover:text-white border border-white/10 hover:border-white/30 px-3 py-2 rounded-lg transition-colors"
                            >
                              Claim Profile
                            </button>
                          )}
                          
                          {canChallenge && (
                            <motion.button 
                              onClick={() => setChallengeTarget(player)}
                              whileHover={{ scale: 1.05 }}
                              whileTap={{ scale: 0.95 }}
                              className="bg-[#FF3B30] text-white px-4 py-2 rounded-lg shadow-lg shadow-[#FF3B30]/20 hover:bg-white hover:text-[#FF3B30] transition-colors flex items-center gap-2 text-xs font-black uppercase tracking-widest"
                            >
                              <Swords size={14} /> Challenge
                            </motion.button>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </LayoutGroup>
            </motion.div>
          )}

          {activeTab === 'community' && (
            <motion.div key="community" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-8 max-w-3xl mx-auto">
              <div className="text-center space-y-2 mb-12">
                <h2 className="text-4xl font-black uppercase tracking-tighter italic">League Activity</h2>
                <p className="text-white/40 text-sm">The official journal of all challenges, matches, and events.</p>
              </div>
              
              <div className="relative border-l border-white/10 ml-4 space-y-8 pb-8">
                {activities.length === 0 ? (
                  <p className="text-white/40 text-sm pl-8">No activity yet.</p>
                ) : (
                  activities.map((activity, idx) => (
                    <motion.div 
                      initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: idx * 0.05 }}
                      key={activity.id} className="relative pl-8"
                    >
                      <div className="absolute -left-3 top-0 w-6 h-6 bg-[#0F0F0F] border-2 border-[#FF3B30] rounded-full flex items-center justify-center">
                        <div className="w-2 h-2 bg-[#FF3B30] rounded-full" />
                      </div>
                      <div className="bg-[#1A1A1A] border border-white/5 p-4 rounded-xl">
                        <p className="text-xs text-[#FF3B30] font-black uppercase tracking-widest mb-1">
                          {formatDistanceToNow(new Date(activity.timestamp), { addSuffix: true })}
                        </p>
                        <p className="text-sm font-medium leading-relaxed">{activity.description}</p>
                      </div>
                    </motion.div>
                  ))
                )}
              </div>
            </motion.div>
          )}

          {activeTab === 'treasury' && (
            <motion.div key="treasury" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-8 max-w-3xl mx-auto">
              <div className="text-center space-y-2 mb-12">
                <h2 className="text-4xl font-black uppercase tracking-tighter italic">Treasury</h2>
                <p className="text-white/40 text-sm">Transparent ledger of all league funds and match fees.</p>
              </div>

              <div className="bg-gradient-to-br from-[#1A1A1A] to-[#0A0A0A] border border-white/10 p-8 rounded-3xl flex items-center justify-between mb-8">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-white/40 mb-1">Total League Funds</p>
                  <h3 className="text-5xl font-black tracking-tighter text-[#FF3B30]">${treasuryBalance.toFixed(2)}</h3>
                </div>
                <div className="w-16 h-16 bg-[#FF3B30]/10 rounded-2xl flex items-center justify-center text-[#FF3B30]">
                  <DollarSign size={32} />
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-black uppercase tracking-widest text-white/60 mb-4">Recent Transactions</h4>
                {treasury.length === 0 ? (
                  <p className="text-white/40 text-sm">No transactions yet.</p>
                ) : (
                  treasury.map(t => (
                    <div key={t.id} className="bg-[#1A1A1A] border border-white/5 p-4 rounded-xl flex items-center justify-between">
                      <div>
                        <p className="text-sm font-bold">{t.description}</p>
                        <p className="text-xs text-white/40 mt-1">{format(new Date(t.timestamp), 'MMM d, yyyy h:mm a')}</p>
                      </div>
                      <div className={`font-mono font-bold ${t.type === 'in' ? 'text-emerald-500' : 'text-[#FF3B30]'}`}>
                        {t.type === 'in' ? '+' : '-'}${t.amount.toFixed(2)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          )}

          {activeTab === 'profile' && (
            <motion.div key="profile" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-8 max-w-2xl mx-auto">
              <div className="text-center space-y-2 mb-12">
                <h2 className="text-4xl font-black uppercase tracking-tighter italic">Your Identity</h2>
                <p className="text-white/40 text-sm">Manage your profile and active challenges.</p>
              </div>
              
              {!user ? (
                <div className="text-center bg-[#1A1A1A] p-12 rounded-3xl border border-white/5">
                  <User size={48} className="mx-auto text-white/20 mb-4" />
                  <h3 className="text-xl font-bold mb-2">Not Logged In</h3>
                  <p className="text-white/40 text-sm mb-6">Login to claim your profile and issue challenges.</p>
                  <button onClick={loginWithGoogle} className="bg-[#FF3B30] text-white px-8 py-3 rounded-full font-black uppercase tracking-widest hover:bg-white hover:text-[#FF3B30] transition-colors">
                    Login with Google
                  </button>
                </div>
              ) : !currentUserPlayer ? (
                <div className="text-center bg-[#1A1A1A] p-12 rounded-3xl border border-white/5">
                  <h3 className="text-xl font-bold mb-2">Profile Not Claimed</h3>
                  <p className="text-white/40 text-sm mb-6">Find your name on the list and click "Claim Profile" to link your account.</p>
                  <button onClick={() => setActiveTab('list')} className="bg-white/10 text-white px-8 py-3 rounded-full font-black uppercase tracking-widest hover:bg-white/20 transition-colors">
                    Go to List
                  </button>
                </div>
              ) : (
                <div className="space-y-8">
                  <div className="relative overflow-hidden bg-gradient-to-br from-[#1A1A1A] to-[#0A0A0A] border border-[#FF3B30]/30 p-8 rounded-3xl shadow-2xl shadow-[#FF3B30]/10">
                    <div className="absolute top-0 right-0 w-64 h-64 bg-[#FF3B30]/10 blur-3xl rounded-full pointer-events-none" />
                    <div className="relative z-10 flex flex-col md:flex-row gap-8 items-center md:items-start">
                      <div className="w-32 h-32 rounded-full bg-white/5 border-4 border-[#FF3B30] overflow-hidden flex items-center justify-center text-4xl font-black">
                        {user.photoURL ? <img src={user.photoURL} alt="Profile" className="w-full h-full object-cover" referrerPolicy="no-referrer" /> : currentUserPlayer.name[0]}
                      </div>
                      <div className="flex-1 text-center md:text-left">
                        <div className="inline-block px-3 py-1 bg-[#FF3B30]/20 text-[#FF3B30] text-[10px] font-black uppercase tracking-widest rounded-full mb-3">
                          Rank #{currentUserPlayer.rank}
                        </div>
                        <h3 className="text-4xl font-black uppercase tracking-tighter leading-none mb-2">{currentUserPlayer.name}</h3>
                        <p className="text-white/40 font-mono text-sm mb-6">Fargo: {currentUserPlayer.fargo ?? '---'} // Robust: {currentUserPlayer.robustness ?? '---'}</p>
                      </div>
                    </div>
                  </div>

                  {/* Active Challenges */}
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-widest text-white/60 mb-4">Your Active Challenges</h4>
                    <div className="space-y-3">
                      {challenges.filter(c => (c.challengerId === user.uid || c.targetId === user.uid) && c.status !== 'completed').length === 0 ? (
                        <p className="text-white/40 text-sm">No active challenges.</p>
                      ) : (
                        challenges.filter(c => (c.challengerId === user.uid || c.targetId === user.uid) && c.status !== 'completed').map(c => (
                          <div key={c.id} className="bg-[#1A1A1A] border border-white/5 p-4 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div>
                              <div className="flex items-center gap-2 mb-1">
                                <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-sm ${
                                  c.status === 'pending' ? 'bg-yellow-500/20 text-yellow-500' :
                                  c.status === 'accepted' ? 'bg-emerald-500/20 text-emerald-500' :
                                  'bg-white/10 text-white/60'
                                }`}>
                                  {c.status}
                                </span>
                                <span className="text-xs font-bold">{c.discipline} (Race to {c.race})</span>
                              </div>
                              <p className="text-sm">
                                {c.challengerId === user.uid ? (
                                  <>You challenged <span className="font-bold">{c.targetName}</span></>
                                ) : (
                                  <><span className="font-bold">{c.challengerName}</span> challenged you</>
                                )}
                              </p>
                              {c.proposedVenue && (
                                <p className="text-xs text-white/40 mt-1 flex items-center gap-1">
                                  <MapPin size={10} /> {c.proposedVenue} @ {format(new Date(c.proposedTime), 'MMM d, h:mm a')}
                                </p>
                              )}
                            </div>
                            
                            {c.status === 'accepted' && !c.matchFeePaid && (
                              <button 
                                onClick={() => handlePayFee(c)}
                                className="bg-emerald-500/20 text-emerald-500 hover:bg-emerald-500 hover:text-white px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-colors whitespace-nowrap"
                              >
                                Pay Match Fee ($20)
                              </button>
                            )}
                            {c.status === 'accepted' && c.matchFeePaid && (
                              <span className="text-emerald-500 text-xs font-black uppercase tracking-widest flex items-center gap-1">
                                <CheckCircle2 size={14} /> Fee Paid
                              </span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {activeTab === 'rules' && (
            <motion.div key="rules" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="bg-[#1A1A1A] p-8 rounded-3xl border border-white/5 space-y-6">
                <div className="w-12 h-12 bg-[#FF3B30]/10 rounded-xl flex items-center justify-center text-[#FF3B30]">
                  <Swords size={24} />
                </div>
                <h2 className="text-4xl font-black uppercase tracking-tighter italic">Challenge<br />Protocol</h2>
                <div className="space-y-4">
                  {[
                    { label: 'First Challenge', value: 'Up to 10 spots above' },
                    { label: 'Standard Play', value: 'Up to 5 spots above' },
                    { label: 'Top 10 Elite', value: 'Up or down 5 spots' },
                    { label: '#1 Champion', value: 'Must play top 5 twice/mo' },
                  ].map((rule) => (
                    <div key={rule.label} className="flex justify-between items-center py-3 border-b border-white/5">
                      <span className="text-[10px] font-black uppercase tracking-widest text-white/40">{rule.label}</span>
                      <span className="text-xs font-bold">{rule.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* --- MODALS --- */}
      
      {/* Claim Profile Modal */}
      <AnimatePresence>
        {claimTarget && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ scale: 0.95, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 20 }}
              className="bg-[#1A1A1A] border border-white/10 rounded-3xl p-6 w-full max-w-md relative overflow-hidden"
            >
              <button onClick={() => setClaimTarget(null)} className="absolute top-6 right-6 text-white/40 hover:text-white">
                <X size={24} />
              </button>
              
              <div className="mb-8">
                <span className="text-[10px] font-black uppercase tracking-widest text-[#FF3B30]">Claim Identity</span>
                <h3 className="text-3xl font-black uppercase tracking-tighter italic leading-none mt-1">
                  {claimTarget.name}
                </h3>
                <p className="text-white/40 text-xs mt-2">Are you sure this is you? This action cannot be undone.</p>
              </div>

              <div className="flex gap-3">
                <button 
                  onClick={() => setClaimTarget(null)} 
                  className="flex-1 bg-white/5 border border-white/10 text-white font-black uppercase tracking-widest p-4 rounded-xl hover:bg-white/10 transition-colors"
                >
                  Cancel
                </button>
                <button 
                  onClick={() => handleClaimProfile(claimTarget)} 
                  className="flex-[2] bg-[#FF3B30] text-white font-black uppercase tracking-widest p-4 rounded-xl hover:bg-white hover:text-[#FF3B30] transition-colors"
                >
                  Yes, Claim Profile
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Challenger Modal */}
      <AnimatePresence>
        {challengeTarget && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ scale: 0.95, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 20 }}
              className="bg-[#1A1A1A] border border-white/10 rounded-3xl p-6 w-full max-w-md relative overflow-hidden"
            >
              <button onClick={() => setChallengeTarget(null)} className="absolute top-6 right-6 text-white/40 hover:text-white">
                <X size={24} />
              </button>
              
              <div className="mb-8">
                <span className="text-[10px] font-black uppercase tracking-widest text-[#FF3B30]">Issue Challenge</span>
                <h3 className="text-3xl font-black uppercase tracking-tighter italic leading-none mt-1">
                  Vs. {challengeTarget.name}
                </h3>
                <p className="text-white/40 text-xs mt-2 font-mono">Target Rank: #{challengeTarget.rank}</p>
              </div>

              <form onSubmit={handleSendChallenge} className="space-y-6">
                <div>
                  <label className="text-[10px] font-black uppercase tracking-widest text-white/60 flex items-center gap-2 mb-2">
                    <Target size={14} /> Select Discipline
                  </label>
                  <select name="discipline" className="w-full bg-white/5 border border-white/10 rounded-xl p-4 outline-none focus:border-[#FF3B30] text-white font-bold appearance-none cursor-pointer">
                    <option value="8-Ball">8-Ball (BCA Rules)</option>
                    <option value="9-Ball">9-Ball (Modified BCA)</option>
                    <option value="10-Ball">10-Ball (Call Shot)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-widest text-white/60 flex items-center gap-2 mb-2">
                    <Activity size={14} /> Race Length (Min 6)
                  </label>
                  <select name="race" className="w-full bg-white/5 border border-white/10 rounded-xl p-4 outline-none focus:border-[#FF3B30] text-white font-bold appearance-none cursor-pointer">
                    {[6, 7, 8, 9, 10, 11, 13, 15].map(n => (
                      <option key={n} value={n}>Race to {n}</option>
                    ))}
                  </select>
                </div>

                <div className="bg-[#FF3B30]/10 border border-[#FF3B30]/20 p-4 rounded-xl">
                  <p className="text-xs text-[#FF3B30] font-medium leading-relaxed">
                    By sending this challenge, the opponent has 48 hours to respond with a venue and time.
                  </p>
                </div>

                <button 
                  type="submit"
                  className="w-full bg-[#FF3B30] text-white font-black uppercase tracking-widest p-4 rounded-xl hover:bg-white hover:text-[#FF3B30] transition-colors"
                >
                  Send Challenge
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Respond Modal */}
      <AnimatePresence>
        {respondTarget && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ scale: 0.95, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 20 }}
              className="bg-[#1A1A1A] border border-white/10 rounded-3xl p-6 w-full max-w-md relative overflow-hidden"
            >
              <button onClick={() => setRespondTarget(null)} className="absolute top-6 right-6 text-white/40 hover:text-white">
                <X size={24} />
              </button>
              
              <div className="mb-6">
                <span className="text-[10px] font-black uppercase tracking-widest text-[#FF3B30]">Incoming Challenge</span>
                <h3 className="text-3xl font-black uppercase tracking-tighter italic leading-none mt-1">
                  {respondTarget.challengerName}
                </h3>
              </div>

              <div className="bg-white/5 p-4 rounded-xl mb-6 border border-white/5 flex justify-between items-center">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-white/40">Discipline</p>
                  <p className="font-bold">{respondTarget.discipline}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-black uppercase tracking-widest text-white/40">Length</p>
                  <p className="font-bold">Race to {respondTarget.race}</p>
                </div>
              </div>

              <form onSubmit={(e) => handleRespondChallenge(e, 'accepted')} className="space-y-6">
                <div>
                  <label className="text-[10px] font-black uppercase tracking-widest text-white/60 flex items-center gap-2 mb-2">
                    <MapPin size={14} /> Propose Venue
                  </label>
                  <select name="venue" className="w-full bg-white/5 border border-white/10 rounded-xl p-4 outline-none focus:border-[#FF3B30] text-white font-bold appearance-none cursor-pointer">
                    <option value="Eagles 4040">Eagles 4040</option>
                    <option value="Valley Hub">Valley Hub</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-widest text-white/60 flex items-center gap-2 mb-2">
                    <Calendar size={14} /> Propose Date & Time
                  </label>
                  <input 
                    type="datetime-local" 
                    name="time"
                    required
                    className="w-full bg-white/5 border border-white/10 rounded-xl p-4 outline-none focus:border-[#FF3B30] text-white font-bold"
                  />
                  <p className="text-[10px] text-white/40 mt-2">Must be played within 10 days of acceptance.</p>
                </div>

                <div className="flex gap-3 pt-2">
                  <button 
                    type="button"
                    onClick={(e) => handleRespondChallenge(e, 'declined')} 
                    className="flex-1 bg-white/5 border border-white/10 text-white font-black uppercase tracking-widest p-4 rounded-xl hover:bg-white/10 transition-colors"
                  >
                    Decline
                  </button>
                  <button 
                    type="submit"
                    className="flex-[2] bg-[#FF3B30] text-white font-black uppercase tracking-widest p-4 rounded-xl hover:bg-white hover:text-[#FF3B30] transition-colors"
                  >
                    Accept & Propose
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Bottom Navigation */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-3rem)] max-w-md">
        <div className="bg-[#1A1A1A]/90 backdrop-blur-2xl border border-white/10 p-2 rounded-2xl shadow-2xl flex items-center justify-between px-4">
          {[
            { id: 'list', icon: Trophy, label: 'List' },
            { id: 'community', icon: Activity, label: 'Feed' },
            { id: 'treasury', icon: DollarSign, label: 'Funds' },
            { id: 'profile', icon: User, label: 'Profile' },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as Tab)}
                className={`relative flex flex-col items-center gap-1 p-3 rounded-xl transition-all ${
                  isActive ? 'text-[#FF3B30]' : 'text-white/40 hover:text-white hover:bg-white/5'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="nav-pill"
                    className="absolute inset-0 bg-[#FF3B30]/10 rounded-xl"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                  />
                )}
                <Icon size={20} className="relative z-10" />
                <span className="text-[8px] font-black uppercase tracking-widest relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        .stroke-text {
          -webkit-text-stroke: 1px rgba(255,255,255,0.2);
        }
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@900&display=swap');
        
        /* Custom scrollbar for webkit */
        ::-webkit-calendar-picker-indicator {
          filter: invert(1);
          opacity: 0.5;
          cursor: pointer;
        }
      `}} />
    </div>
  );
}
