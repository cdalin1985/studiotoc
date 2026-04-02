/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'motion/react';
import { Trophy, Info, Swords, Search, Zap, Target, Activity, Bell, User, MessageSquare, Lightbulb, ChevronRight, ThumbsUp, X, MapPin, Calendar, Clock, DollarSign, LogIn, LogOut, CheckCircle2, Shield, AlertTriangle, MessageCircle } from 'lucide-react';
import { INITIAL_PLAYERS, PRE_APPROVED_ADMINS, Player as PlayerType } from './constants';
import { db, auth, storage, loginWithGoogle, logout, messaging } from './firebase';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { collection, doc, onSnapshot, setDoc, updateDoc, addDoc, deleteDoc, query, orderBy, getDocs, writeBatch } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { getToken, onMessage } from 'firebase/messaging';
import { format, formatDistanceToNow } from 'date-fns';
import { ChallengeChat } from './components/ChallengeChat';

type Tab = 'list' | 'profile' | 'community' | 'treasury' | 'rules' | 'admin';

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
  const [feedback, setFeedback] = useState<any[]>([]);
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [leagueSettings, setLeagueSettings] = useState<any>(null);
  const [communityTab, setCommunityTab] = useState<'activity' | 'feedback'>('activity');

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<Tab>('list');

  const [isFirstChallenge, setIsFirstChallenge] = useState<boolean>(false);
  const [showNotifications, setShowNotifications] = useState(false);

  const [challengeTarget, setChallengeTarget] = useState<any | null>(null);
  const [respondTarget, setRespondTarget] = useState<any | null>(null);
  const [chatTargetId, setChatTargetId] = useState<string | null>(null);
  const [claimTarget, setClaimTarget] = useState<any | null>(null);
  const [activeMatch, setActiveMatch] = useState<any | null>(null);
  const warnedChallengeIds = useRef<Set<string>>(new Set());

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
    let unsubUser: (() => void) | null = null;

    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setIsAuthReady(true);

      if (unsubUser) {
        unsubUser();
        unsubUser = null;
      }

      if (u) {
        // Ensure user doc exists
        const userRef = doc(db, 'users', u.uid);
        unsubUser = onSnapshot(userRef, (docSnap) => {
          if (docSnap.exists()) {
            setDbUser(docSnap.data());
          } else {
            setDoc(userRef, {
              email: u.email,
              role: 'player',
              displayName: u.displayName,
              photoURL: u.photoURL,
              createdAt: new Date().toISOString()
            }).catch(err => console.error("Error creating user doc:", err));
          }
        }, (error) => {
          console.error("Error fetching user doc:", error);
        });
      } else {
        setDbUser(null);
      }
    });
    return () => {
      unsubscribe();
      if (unsubUser) unsubUser();
    };
  }, []);

  const requestNotificationPermission = async () => {
    if (!user) return;
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        const token = await getToken(messaging, { vapidKey: 'BHOdadjKJta2QYUeM7t9Z3h-DMB_5jKS1nJrIN2-zzzx6h5URC_f9B6aZptGf5_WfHDZDWPBqX9EAqrU_FbOUhw' });
        if (token) {
          await updateDoc(doc(db, 'users', user.uid), { fcmToken: token });
          showToast('Notifications enabled successfully!', 'success');
        }
      } else {
        showToast('Notification permission denied.', 'error');
      }
    } catch (e: any) {
      console.error('An error occurred while retrieving token. ', e);
    }
  };

  useEffect(() => {
    const unsubscribe = onMessage(messaging, (payload) => {
      console.log('Message received. ', payload);
      if (payload.notification) {
        showToast(`${payload.notification.title}: ${payload.notification.body}`, 'info');
      }
    });

    return () => {
      unsubscribe();
    };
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
        batch.commit().catch(err => console.error("Error bootstrapping players:", err));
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
    }, (error) => {
      console.error("Error fetching challenges:", error);
    });

    // Fetch Activities
    const qActivities = query(collection(db, 'activities'), orderBy('timestamp', 'desc'));
    const unsubActivities = onSnapshot(qActivities, (snapshot) => {
      setActivities(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (error) => {
      console.error("Error fetching activities:", error);
    });

    // Fetch Treasury
    const qTreasury = query(collection(db, 'treasury'), orderBy('timestamp', 'desc'));
    const unsubTreasury = onSnapshot(qTreasury, (snapshot) => {
      setTreasury(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (error) => {
      console.error("Error fetching treasury:", error);
    });

    // Fetch Feedback
    const qFeedback = query(collection(db, 'feedback'), orderBy('createdAt', 'desc'));
    const unsubFeedback = onSnapshot(qFeedback, (snapshot) => {
      setFeedback(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (error) => {
      console.error("Error fetching feedback:", error);
    });

    // Fetch League Settings
    const unsubSettings = onSnapshot(doc(db, 'settings', 'league'), (docSnap) => {
      if (docSnap.exists()) {
        setLeagueSettings(docSnap.data());
      }
    }, (error) => {
      console.error("Error fetching settings:", error);
    });

    return () => {
      unsubPlayers();
      unsubChallenges();
      unsubActivities();
      unsubTreasury();
      unsubFeedback();
      unsubSettings();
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
  const isAdmin = !!user && ((user.email === 'chase.dalin@gmail.com' && user.emailVerified) || dbUser?.role === 'admin');

  useEffect(() => {
    if (!isAuthReady || !isAdmin) return;
    const unsubUsers = onSnapshot(collection(db, 'users'), (snapshot) => {
      setAllUsers(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (error) => {
      console.error("Error fetching users:", error);
    });
    return () => unsubUsers();
  }, [isAuthReady, isAdmin]);

  const handleUpdateUserRole = async (userId: string, newRole: string) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'users', userId), { role: newRole });
      showToast('User role updated', 'success');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleDeleteUser = async (userId: string) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'users', userId));
      showToast('User deleted', 'success');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleUpdatePlayerRank = async (playerId: string, newRank: number) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'players', playerId), { rank: newRank });
      showToast('Player rank updated', 'success');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleDeleteActivity = async (activityId: string) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'activities', activityId));
      showToast('Activity deleted', 'success');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please upload an image file', 'error');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      showToast('Image must be less than 5MB', 'error');
      return;
    }

    try {
      const storageRef = ref(storage, `profiles/${user.uid}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);

      await updateDoc(doc(db, 'users', user.uid), {
        photoURL: url
      });

      showToast('Profile picture updated', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0]) return;
    const file = e.target.files[0];

    try {
      showToast('Uploading logo...', 'info');
      const storageRef = ref(storage, `settings/logo_${Date.now()}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);

      await setDoc(doc(db, 'settings', 'league'), {
        logoUrl: url,
        updatedAt: new Date().toISOString()
      }, { merge: true });

      showToast('Logo updated successfully!', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleClaimProfile = async (player: any) => {
    if (!user) return loginWithGoogle();
    try {
      await updateDoc(doc(db, 'players', player.id), {
        isClaimed: true,
        claimedByUid: user.uid
      });

      const updates: any = {
        claimedPlayerId: player.id
      };

      if (PRE_APPROVED_ADMINS.includes(player.name)) {
        updates.role = 'admin';
      }

      await updateDoc(doc(db, 'users', user.uid), updates);

      await addDoc(collection(db, 'activities'), {
        type: 'player_claimed',
        description: `${user.displayName || 'A user'} claimed the profile for ${player.name}.`,
        timestamp: new Date().toISOString(),
        relatedId: player.id
      });
      showToast(`Successfully claimed ${player.name}!${updates.role === 'admin' ? ' You are now an admin.' : ''}`, 'success');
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

  const handleRespondChallenge = async (e: React.FormEvent | null, action: 'accepted' | 'declined' | 'propose') => {
    if (e) e.preventDefault();
    if (!respondTarget) return;

    try {
      if (action === 'declined') {
        await updateDoc(doc(db, 'challenges', respondTarget.id), {
          status: 'declined',
          updatedAt: new Date().toISOString()
        });
        await addDoc(collection(db, 'activities'), {
          type: 'challenge_declined',
          description: `${user?.uid === respondTarget.targetId ? respondTarget.targetName : respondTarget.challengerName} declined the challenge.`,
          timestamp: new Date().toISOString(),
          relatedId: respondTarget.id
        });
        showToast('Challenge declined.', 'info');
      } else if (action === 'propose') {
        if (!e) return;
        const formData = new FormData(e.target as HTMLFormElement);
        const venue = formData.get('venue') as string;
        const time = formData.get('time') as string;

        const newProposal = {
          id: Math.random().toString(36).substring(7),
          proposedBy: user?.uid,
          proposedTime: time,
          proposedVenue: venue,
          createdAt: new Date().toISOString()
        };

        await updateDoc(doc(db, 'challenges', respondTarget.id), {
          status: 'negotiating',
          negotiationHistory: [...(respondTarget.negotiationHistory || []), newProposal],
          updatedAt: new Date().toISOString()
        });

        await addDoc(collection(db, 'activities'), {
          type: 'challenge_negotiation',
          description: `${user?.uid === respondTarget.targetId ? respondTarget.targetName : respondTarget.challengerName} proposed a new time and venue.`,
          timestamp: new Date().toISOString(),
          relatedId: respondTarget.id
        });

        showToast('Proposal sent!', 'success');
      } else if (action === 'accepted') {
        const lastProposal = respondTarget.negotiationHistory?.[respondTarget.negotiationHistory.length - 1];
        if (!lastProposal) throw new Error('No proposal to accept');

        await updateDoc(doc(db, 'challenges', respondTarget.id), {
          status: 'accepted',
          proposedVenue: lastProposal.proposedVenue,
          proposedTime: lastProposal.proposedTime,
          updatedAt: new Date().toISOString()
        });

        await addDoc(collection(db, 'activities'), {
          type: 'challenge_accepted',
          description: `${user?.uid === respondTarget.targetId ? respondTarget.targetName : respondTarget.challengerName} accepted the challenge terms.`,
          timestamp: new Date().toISOString(),
          relatedId: respondTarget.id
        });
        showToast('Challenge accepted!', 'success');
      }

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

  const handleStartMatch = async (challenge: any) => {
    try {
      await updateDoc(doc(db, 'challenges', challenge.id), {
        status: 'in_progress',
        challengerScore: 0,
        targetScore: 0,
        updatedAt: new Date().toISOString()
      });
      await addDoc(collection(db, 'activities'), {
        type: 'match_started',
        description: `The match between ${challenge.challengerName} and ${challenge.targetName} has started!`,
        timestamp: new Date().toISOString(),
        relatedId: challenge.id
      });
      setActiveMatch(challenge);
      showToast('Match started!', 'success');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return loginWithGoogle();

    const formData = new FormData(e.target as HTMLFormElement);
    const type = formData.get('type') as string;
    const content = formData.get('content') as string;
    const isAnonymous = formData.get('isAnonymous') === 'on';

    try {
      await addDoc(collection(db, 'feedback'), {
        type,
        content,
        isAnonymous,
        authorId: isAnonymous ? null : user.uid,
        authorName: isAnonymous ? null : (currentUserPlayer?.name || user.displayName || 'Anonymous'),
        createdAt: new Date().toISOString()
      });
      showToast('Feedback submitted successfully!', 'success');
      (e.target as HTMLFormElement).reset();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleUpdateScore = async (challengeId: string, isChallenger: boolean, increment: number) => {
    const challenge = challenges.find(c => c.id === challengeId);
    if (!challenge) return;

    const field = isChallenger ? 'challengerScore' : 'targetScore';
    const currentScore = challenge[field] || 0;
    const newScore = Math.max(0, currentScore + increment);

    try {
      await updateDoc(doc(db, 'challenges', challengeId), {
        [field]: newScore,
        updatedAt: new Date().toISOString()
      });
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleSubmitMatch = async (challenge: any) => {
    try {
      await updateDoc(doc(db, 'challenges', challenge.id), {
        status: 'awaiting_confirmation',
        updatedAt: new Date().toISOString()
      });
      showToast('Match submitted! Awaiting confirmation.', 'success');
      setActiveMatch(null);
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleConfirmMatch = async (challenge: any) => {
    try {
      const challengerScore = challenge.challengerScore || 0;
      const targetScore = challenge.targetScore || 0;
      const challengerWon = challengerScore > targetScore;
      const winnerId = challengerWon ? challenge.challengerId : challenge.targetId;
      const winnerName = challengerWon ? challenge.challengerName : challenge.targetName;

      const challengerPlayer = players.find(p => p.claimedByUid === challenge.challengerId);
      const targetPlayer = players.find(p => p.claimedByUid === challenge.targetId);

      if (!challengerPlayer || !targetPlayer) throw new Error("Players not found");

      const batch = writeBatch(db);

      // Rank logic
      const winnerPlayer = challengerWon ? challengerPlayer : targetPlayer;
      const loserPlayer = challengerWon ? targetPlayer : challengerPlayer;

      if (winnerPlayer.rank > loserPlayer.rank) {
        const newWinnerRank = loserPlayer.rank;
        const oldWinnerRank = winnerPlayer.rank;

        // Update winner
        batch.update(doc(db, 'players', winnerPlayer.id), {
          rank: newWinnerRank
        });

        // Update everyone in between
        players.forEach(p => {
          if (p.rank >= newWinnerRank && p.rank < oldWinnerRank) {
            batch.update(doc(db, 'players', p.id), {
              rank: p.rank + 1
            });
          }
        });
      }

      // Update challenge
      batch.update(doc(db, 'challenges', challenge.id), {
        status: 'completed',
        winnerId,
        updatedAt: new Date().toISOString()
      });

      // Add activity
      const activityRef = doc(collection(db, 'activities'));
      batch.set(activityRef, {
        type: 'match_completed',
        description: `${winnerName} won the match against ${challengerWon ? challenge.targetName : challenge.challengerName} (${challengerScore}-${targetScore}).`,
        timestamp: new Date().toISOString(),
        relatedId: challenge.id
      });

      await batch.commit();
      showToast('Match confirmed and ranks updated!', 'success');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const filteredPlayers = players.filter(p =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const isMyTurnToNegotiate = (c: any) => {
    if (c.status === 'pending') return c.targetId === user?.uid;
    if (c.status === 'negotiating') {
      const lastProposal = c.negotiationHistory?.[c.negotiationHistory.length - 1];
      return lastProposal?.proposedBy !== user?.uid && (c.challengerId === user?.uid || c.targetId === user?.uid);
    }
    return false;
  };

  const getDeadlineWarning = (c: any) => {
    if (c.status !== 'pending' && c.status !== 'negotiating') return null;

    const updatedAt = c.updatedAt || c.createdAt;
    if (!updatedAt) return null;

    const deadline = new Date(updatedAt).getTime() + 48 * 60 * 60 * 1000;
    const now = new Date().getTime();
    const hoursRemaining = (deadline - now) / (1000 * 60 * 60);
    const isMyTurn = isMyTurnToNegotiate(c);

    if (hoursRemaining <= 0) {
      return (
        <div className="flex items-center gap-1 text-brand-red text-[10px] font-serif tracking-widest text-sm uppercase mt-2">
          <AlertTriangle size={12} /> {isMyTurn ? 'Your Deadline Expired' : 'Opponent Deadline Expired'}
        </div>
      );
    } else if (hoursRemaining <= 24) {
      return (
        <div className={`flex items-center gap-1 text-[10px] font-serif tracking-widest text-sm uppercase mt-2 ${isMyTurn ? 'text-brand-red' : 'text-orange-500'}`}>
          <Clock size={12} /> {Math.ceil(hoursRemaining)}h Remaining {isMyTurn ? 'For You' : 'For Opponent'}
        </div>
      );
    }
    return null;
  };

  const pendingIncomingChallenges = challenges.filter(isMyTurnToNegotiate);

  useEffect(() => {
    if (!user || pendingIncomingChallenges.length === 0) return;

    pendingIncomingChallenges.forEach(c => {
      if (warnedChallengeIds.current.has(c.id)) return;

      const updatedAt = c.updatedAt || c.createdAt;
      if (!updatedAt) return;

      const deadline = new Date(updatedAt).getTime() + 48 * 60 * 60 * 1000;
      const now = new Date().getTime();
      const hoursRemaining = (deadline - now) / (1000 * 60 * 60);

      if (hoursRemaining <= 24 && hoursRemaining > 0) {
        showToast(`You have less than 24h to respond to ${c.challengerId === user.uid ? c.targetName : c.challengerName}'s challenge!`, 'error');
        warnedChallengeIds.current.add(c.id);
      } else if (hoursRemaining <= 0) {
        showToast(`Your deadline to respond to ${c.challengerId === user.uid ? c.targetName : c.challengerName} has expired!`, 'error');
        warnedChallengeIds.current.add(c.id);
      }
    });
  }, [challenges, user]); // Depend on challenges to re-evaluate when challenges update

  const treasuryBalance = treasury.reduce((acc, t) => t.type === 'in' ? acc + t.amount : acc - t.amount, 0);

  if (!isAuthReady) return <div className="min-h-screen bg-black/40 flex items-center justify-center text-white">Loading...</div>;

  return (
    <div className="min-h-screen bg-black/40 text-[#EAEAEA] font-sans selection:bg-brand-red selection:text-white overflow-x-hidden pb-32">

      {/* TOASTS */}
      <div className="fixed top-24 left-1/2 -translate-x-1/2 z-[200] flex flex-col gap-2 pointer-events-none">
        <AnimatePresence>
          {toasts.map(t => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: -20, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -20, scale: 0.9 }}
              className={`px-6 py-3 rounded-full font-bold text-sm shadow-2xl flex items-center gap-2 ${t.type === 'success' ? 'bg-brand-red text-white' :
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
        <div className="bg-brand-red text-white px-4 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-4 z-[100] relative">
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
        <div className="absolute -top-[10%] -left-[10%] w-[40%] h-[40%] bg-brand-red blur-[120px] rounded-full" />
        <div className="absolute top-[60%] -right-[10%] w-[30%] h-[30%] bg-brand-red blur-[100px] rounded-full opacity-50" />
      </div>

      {/* Top Navigation Rail */}
      <nav className="sticky top-0 left-0 right-0 z-40 bg-black/40/80 backdrop-blur-xl border-b border-white/5 px-6 py-4">
        <div className="max-w-5xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-brand-red flex items-center justify-center rounded-sm rotate-3 hover:rotate-0 transition-transform cursor-pointer">
              <Zap size={20} className="text-white fill-current" />
            </div>
            <div>
              <h1 className="text-xl font-semibold uppercase tracking-tighter leading-none">
                TOC <span className="text-brand-red">LEAGUE</span>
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
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-brand-red rounded-full border-2 border-[#0F0F0F]" />
                    )}
                  </button>

                  <AnimatePresence>
                    {showNotifications && (
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        className="absolute right-0 mt-4 w-80 bg-brand-surface border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50"
                      >
                        <div className="p-4 border-b border-white/5 bg-white/[0.02]">
                          <h4 className="font-serif tracking-widest text-sm uppercase text-xs text-white/60">Notifications</h4>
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
                                <div className="w-8 h-8 rounded-full bg-brand-red/20 text-brand-red flex items-center justify-center shrink-0 mt-1">
                                  <Swords size={14} />
                                </div>
                                <div>
                                  <p className="text-sm font-bold">
                                    {c.status === 'pending'
                                      ? `${c.challengerName} challenged you!`
                                      : `New proposal from ${c.negotiationHistory?.[c.negotiationHistory.length - 1]?.proposedBy === c.challengerId ? c.challengerName : c.targetName}`}
                                  </p>
                                  <p className="text-xs text-white/40 mt-1">{c.discipline} • Race to {c.race}.</p>
                                  {getDeadlineWarning(c)}
                                </div>
                              </button>
                            ))
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
                <div className="flex items-center gap-4 border-l border-white/10 pl-4">
                  <button
                    onClick={requestNotificationPermission}
                    className="text-white/40 hover:text-brand-red transition-colors flex items-center gap-2 text-xs font-bold uppercase tracking-widest"
                    title="Enable Push Notifications"
                  >
                    <Bell size={16} /> <span className="hidden sm:inline">Enable Push</span>
                  </button>
                  <button onClick={logout} className="text-white/40 hover:text-white transition-colors flex items-center gap-2 text-xs font-bold uppercase tracking-widest">
                    <LogOut size={16} /> <span className="hidden sm:inline">Logout</span>
                  </button>
                </div>
              </>
            ) : (
              <button onClick={loginWithGoogle} className="bg-white text-black px-4 py-2 rounded-full text-xs font-serif tracking-widest text-sm uppercase hover:bg-white/90 transition-colors flex items-center gap-2">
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
                <div className="relative flex items-center gap-6">
                  <div className="h-32 w-32 md:h-48 md:w-48 relative shrink-0">
                    <img
                      src={leagueSettings?.logoUrl || "/logo.png"}
                      alt="Top of the Capital Logo"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                        e.currentTarget.nextElementSibling?.classList.remove('hidden');
                      }}
                    />
                    <div className="hidden absolute inset-0 bg-brand-surface border border-white/10 rounded-2xl flex items-center justify-center">
                      <Trophy className="w-12 h-12 text-brand-red" />
                    </div>
                  </div>
                  <div>
                    <span className="absolute -top-6 left-0 text-[10px] font-semibold uppercase tracking-[0.4em] text-brand-red">The List</span>
                    <h2 className="text-6xl md:text-8xl font-serif font-light tracking-wide leading-[0.85]">
                      Top of the<br />
                      <span className="text-transparent stroke-text font-semibold">Capital</span>
                    </h2>
                  </div>
                </div>

                <div className="w-full md:w-72 relative group">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-white/20 group-focus-within:text-brand-red transition-colors" size={16} />
                  <input
                    type="text"
                    placeholder="FIND PLAYER..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-white/5 border-b-2 border-white/10 py-4 pl-12 pr-4 text-xs font-semibold tracking-widest focus:outline-none focus:border-brand-red transition-all placeholder:text-white/10"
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
                        className={`group relative overflow-hidden bg-brand-surface border p-4 rounded-xl transition-all flex items-center justify-between gap-4 ${isMe ? 'border-brand-red shadow-[0_0_20px_rgba(255,59,48,0.1)]' : 'border-white/5 hover:border-white/20'
                          }`}
                      >
                        <div className="flex items-center gap-6 flex-1">
                          <div className={`w-16 text-center font-semibold italic tracking-tighter leading-none ${player.rank <= 3 ? 'text-brand-red text-4xl' : 'text-white/40 text-3xl'}`}>
                            {player.rank}
                          </div>

                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <h3 className="font-semibold uppercase tracking-tight text-xl md:text-2xl leading-none">
                                {player.name}
                              </h3>
                              {player.rank <= 3 && <Trophy size={16} className="text-brand-red" />}
                              {isMe && <span className="bg-brand-red/20 text-brand-red text-[8px] px-2 py-0.5 rounded-sm font-bold uppercase tracking-widest">You</span>}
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
                              className="text-[10px] font-serif tracking-widest text-sm uppercase text-white/40 hover:text-white border border-white/10 hover:border-white/30 px-3 py-2 rounded-lg transition-colors"
                            >
                              Claim Profile
                            </button>
                          )}

                          {canChallenge && (
                            <motion.button
                              onClick={() => setChallengeTarget(player)}
                              whileHover={{ scale: 1.05 }}
                              whileTap={{ scale: 0.95 }}
                              className="bg-brand-red text-white px-4 py-2 rounded-lg shadow-lg shadow-[#FF3B30]/20 hover:bg-white hover:text-brand-red transition-colors flex items-center gap-2 text-xs font-serif tracking-widest text-sm uppercase"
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
              <div className="text-center space-y-2 mb-8">
                <h2 className="text-4xl font-serif text-3xl font-light tracking-wide">Community</h2>
                <p className="text-white/40 text-sm">Activity, feedback, and suggestions.</p>
              </div>

              <div className="flex justify-center gap-4 mb-8">
                <button
                  onClick={() => setCommunityTab('activity')}
                  className={`px-6 py-2 rounded-full font-bold text-sm uppercase tracking-widest transition-colors ${communityTab === 'activity' ? 'bg-brand-red text-white' : 'bg-white/5 text-white/40 hover:bg-white/10 hover:text-white'
                    }`}
                >
                  Activity Feed
                </button>
                <button
                  onClick={() => setCommunityTab('feedback')}
                  className={`px-6 py-2 rounded-full font-bold text-sm uppercase tracking-widest transition-colors ${communityTab === 'feedback' ? 'bg-brand-red text-white' : 'bg-white/5 text-white/40 hover:bg-white/10 hover:text-white'
                    }`}
                >
                  Feedback
                </button>
              </div>

              {communityTab === 'activity' ? (
                <div className="relative border-l border-white/10 ml-4 space-y-8 pb-8">
                  {activities.length === 0 ? (
                    <p className="text-white/40 text-sm pl-8">No activity yet.</p>
                  ) : (
                    activities.map((activity, idx) => (
                      <motion.div
                        initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: idx * 0.05 }}
                        key={activity.id} className="relative pl-8"
                      >
                        <div className="absolute -left-3 top-0 w-6 h-6 bg-black/40 border-2 border-brand-red rounded-full flex items-center justify-center">
                          <div className="w-2 h-2 bg-brand-red rounded-full" />
                        </div>
                        <div className="bg-brand-surface border border-white/5 p-4 rounded-xl">
                          <p className="text-xs text-brand-red font-serif tracking-widest text-sm uppercase mb-1">
                            {formatDistanceToNow(new Date(activity.timestamp), { addSuffix: true })}
                          </p>
                          <p className="text-sm font-medium leading-relaxed">{activity.description}</p>
                        </div>
                      </motion.div>
                    ))
                  )}
                </div>
              ) : (
                <div className="space-y-8">
                  <div className="bg-brand-surface border border-white/10 p-6 rounded-2xl">
                    <h3 className="text-xl font-serif tracking-widest text-sm uppercase mb-4">Submit Feedback</h3>
                    <form onSubmit={handleSubmitFeedback} className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <select name="type" required className="bg-black/40 border border-white/10 text-white rounded-xl p-3 focus:outline-none focus:border-brand-red transition-colors appearance-none">
                          <option value="like">Like 👍</option>
                          <option value="dislike">Dislike 👎</option>
                          <option value="suggestion">Suggestion 💡</option>
                        </select>
                        <label className="flex items-center gap-3 bg-black/40 border border-white/10 rounded-xl p-3 cursor-pointer hover:border-white/20 transition-colors">
                          <input type="checkbox" name="isAnonymous" className="w-5 h-5 accent-brand-red" />
                          <span className="text-sm font-medium text-white/60">Submit Anonymously</span>
                        </label>
                      </div>
                      <textarea
                        name="content"
                        required
                        placeholder="Share your thoughts, ideas, or concerns..."
                        className="w-full bg-black/40 border border-white/10 text-white rounded-xl p-4 min-h-[120px] focus:outline-none focus:border-brand-red transition-colors resize-none"
                      />
                      <button type="submit" className="w-full bg-brand-red text-white font-serif tracking-widest text-sm uppercase p-4 rounded-xl hover:bg-white hover:text-brand-red transition-colors">
                        Submit
                      </button>
                    </form>
                  </div>

                  <div className="space-y-4">
                    <h3 className="text-xl font-serif tracking-widest text-sm uppercase mb-4">Community Voice</h3>
                    {feedback.length === 0 ? (
                      <p className="text-white/40 text-sm">No feedback submitted yet.</p>
                    ) : (
                      feedback.map((item, idx) => (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.05 }}
                          key={item.id} className="bg-brand-surface border border-white/5 p-5 rounded-xl flex gap-4"
                        >
                          <div className="text-2xl">
                            {item.type === 'like' ? '👍' : item.type === 'dislike' ? '👎' : '💡'}
                          </div>
                          <div className="flex-1">
                            <div className="flex justify-between items-start mb-2">
                              <span className="text-xs font-serif tracking-widest text-sm uppercase text-white/40">
                                {item.isAnonymous ? 'Anonymous' : item.authorName}
                              </span>
                              <span className="text-xs text-white/20">
                                {formatDistanceToNow(new Date(item.createdAt), { addSuffix: true })}
                              </span>
                            </div>
                            <p className="text-sm text-white/80 leading-relaxed whitespace-pre-wrap">{item.content}</p>
                          </div>
                        </motion.div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {activeTab === 'treasury' && (
            <motion.div key="treasury" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-8 max-w-3xl mx-auto">
              <div className="text-center space-y-2 mb-12">
                <h2 className="text-4xl font-serif text-3xl font-light tracking-wide">Treasury</h2>
                <p className="text-white/40 text-sm">Transparent ledger of all league funds and match fees.</p>
              </div>

              <div className="bg-gradient-to-br from-[#1A1A1A] to-[#0A0A0A] border border-white/10 p-8 rounded-2xl flex items-center justify-between mb-8">
                <div>
                  <p className="text-[10px] font-serif tracking-widest text-sm uppercase text-white/40 mb-1">Total League Funds</p>
                  <h3 className="text-5xl font-semibold tracking-tighter text-brand-red">${treasuryBalance.toFixed(2)}</h3>
                </div>
                <div className="w-16 h-16 bg-brand-red/10 rounded-2xl flex items-center justify-center text-brand-red">
                  <DollarSign size={32} />
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-serif tracking-widest text-sm uppercase text-white/60 mb-4">Recent Transactions</h4>
                {treasury.length === 0 ? (
                  <p className="text-white/40 text-sm">No transactions yet.</p>
                ) : (
                  treasury.map(t => (
                    <div key={t.id} className="bg-brand-surface border border-white/5 p-4 rounded-xl flex items-center justify-between">
                      <div>
                        <p className="text-sm font-bold">{t.description}</p>
                        <p className="text-xs text-white/40 mt-1">{format(new Date(t.timestamp), 'MMM d, yyyy h:mm a')}</p>
                      </div>
                      <div className={`font-mono font-bold ${t.type === 'in' ? 'text-emerald-500' : 'text-brand-red'}`}>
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
                <h2 className="text-4xl font-serif text-3xl font-light tracking-wide">Your Identity</h2>
                <p className="text-white/40 text-sm">Manage your profile and active challenges.</p>
              </div>

              {!user ? (
                <div className="text-center bg-brand-surface p-12 rounded-2xl border border-white/5">
                  <User size={48} className="mx-auto text-white/20 mb-4" />
                  <h3 className="text-xl font-bold mb-2">Not Logged In</h3>
                  <p className="text-white/40 text-sm mb-6">Login to claim your profile and issue challenges.</p>
                  <button onClick={loginWithGoogle} className="bg-brand-red text-white px-8 py-3 rounded-full font-serif tracking-widest text-sm uppercase hover:bg-white hover:text-brand-red transition-colors">
                    Login with Google
                  </button>
                </div>
              ) : !currentUserPlayer ? (
                <div className="text-center bg-brand-surface p-12 rounded-2xl border border-white/5">
                  <h3 className="text-xl font-bold mb-2">Profile Not Claimed</h3>
                  <p className="text-white/40 text-sm mb-6">Find your name on the list and click "Claim Profile" to link your account.</p>
                  <button onClick={() => setActiveTab('list')} className="bg-white/10 text-white px-8 py-3 rounded-full font-serif tracking-widest text-sm uppercase hover:bg-white/20 transition-colors">
                    Go to List
                  </button>
                </div>
              ) : (
                <div className="space-y-8">
                  <div className="relative overflow-hidden bg-gradient-to-br from-[#1A1A1A] to-[#0A0A0A] border border-brand-red/30 p-8 rounded-2xl shadow-2xl shadow-[#FF3B30]/10">
                    <div className="absolute top-0 right-0 w-64 h-64 bg-brand-red/10 blur-3xl rounded-full pointer-events-none" />
                    <div className="relative z-10 flex flex-col md:flex-row gap-8 items-center md:items-start">
                      <div className="relative group">
                        <div className="w-32 h-32 rounded-full bg-white/5 border-4 border-brand-red overflow-hidden flex items-center justify-center text-4xl font-semibold relative">
                          {(dbUser?.photoURL || user.photoURL) ? <img src={dbUser?.photoURL || user.photoURL} alt="Profile" className="w-full h-full object-cover" referrerPolicy="no-referrer" /> : currentUserPlayer.name[0]}

                          <label className="absolute inset-0 bg-black/40 md:bg-black/60 flex flex-col items-center justify-center opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity cursor-pointer">
                            <span className="text-xs font-bold uppercase tracking-widest text-white drop-shadow-md">Upload</span>
                            <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                          </label>
                        </div>
                      </div>
                      <div className="flex-1 text-center md:text-left">
                        <div className="inline-block px-3 py-1 bg-brand-red/20 text-brand-red text-[10px] font-serif tracking-widest text-sm uppercase rounded-full mb-3">
                          Rank #{currentUserPlayer.rank}
                        </div>
                        <h3 className="text-4xl font-semibold uppercase tracking-tighter leading-none mb-2">{currentUserPlayer.name}</h3>
                        <p className="text-white/40 font-mono text-sm mb-6">Fargo: {currentUserPlayer.fargo ?? '---'} // Robust: {currentUserPlayer.robustness ?? '---'}</p>
                      </div>
                    </div>
                  </div>

                  {/* Active Challenges */}
                  <div>
                    <h4 className="text-xs font-serif tracking-widest text-sm uppercase text-white/60 mb-4">Your Active Challenges</h4>
                    <div className="space-y-3">
                      {challenges.filter(c => (c.challengerId === user.uid || c.targetId === user.uid) && c.status !== 'completed').length === 0 ? (
                        <p className="text-white/40 text-sm">No active challenges.</p>
                      ) : (
                        challenges.filter(c => (c.challengerId === user.uid || c.targetId === user.uid) && c.status !== 'completed').map(c => (
                          <div key={c.id} className="bg-brand-surface border border-white/5 p-4 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div>
                              <div className="flex items-center gap-2 mb-1">
                                <span className={`text-[10px] font-serif tracking-widest text-sm uppercase px-2 py-0.5 rounded-sm ${c.status === 'pending' ? 'bg-yellow-500/20 text-yellow-500' :
                                    c.status === 'negotiating' ? 'bg-orange-500/20 text-orange-500' :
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
                              {c.status === 'accepted' && c.proposedVenue && (
                                <p className="text-xs text-white/40 mt-1 flex items-center gap-1">
                                  <MapPin size={10} /> {c.proposedVenue} @ {format(new Date(c.proposedTime), 'MMM d, h:mm a')}
                                </p>
                              )}
                              {c.status === 'negotiating' && c.negotiationHistory?.length > 0 && (
                                <p className="text-xs text-orange-500/80 mt-1 flex items-center gap-1">
                                  <MapPin size={10} /> Proposed: {c.negotiationHistory[c.negotiationHistory.length - 1].proposedVenue} @ {format(new Date(c.negotiationHistory[c.negotiationHistory.length - 1].proposedTime), 'MMM d, h:mm a')}
                                </p>
                              )}
                              {getDeadlineWarning(c)}
                            </div>

                            <div className="flex flex-col gap-2 items-end">
                              {c.status === 'pending' && c.targetId === user.uid && (
                                <button
                                  onClick={() => setRespondTarget(c)}
                                  className="bg-brand-red text-white hover:bg-white hover:text-brand-red px-4 py-2 rounded-lg text-xs font-serif tracking-widest text-sm uppercase transition-colors whitespace-nowrap"
                                >
                                  Respond to Challenge
                                </button>
                              )}
                              {c.status === 'negotiating' && isMyTurnToNegotiate(c) && (
                                <button
                                  onClick={() => setRespondTarget(c)}
                                  className="bg-brand-red text-white hover:bg-white hover:text-brand-red px-4 py-2 rounded-lg text-xs font-serif tracking-widest text-sm uppercase transition-colors whitespace-nowrap"
                                >
                                  Respond to Proposal
                                </button>
                              )}
                              {c.status === 'accepted' && !c.matchFeePaid && (
                                <button
                                  onClick={() => handlePayFee(c)}
                                  className="bg-emerald-500/20 text-emerald-500 hover:bg-emerald-500 hover:text-white px-4 py-2 rounded-lg text-xs font-serif tracking-widest text-sm uppercase transition-colors whitespace-nowrap"
                                >
                                  Pay Match Fee ($20)
                                </button>
                              )}
                              {c.status === 'accepted' && c.matchFeePaid && (
                                <button
                                  onClick={() => handleStartMatch(c)}
                                  className="bg-brand-red text-white hover:bg-white hover:text-brand-red px-4 py-2 rounded-lg text-xs font-serif tracking-widest text-sm uppercase transition-colors whitespace-nowrap"
                                >
                                  Start Match
                                </button>
                              )}
                              {c.status === 'in_progress' && (
                                <button
                                  onClick={() => setActiveMatch(c)}
                                  className="bg-brand-red text-white hover:bg-white hover:text-brand-red px-4 py-2 rounded-lg text-xs font-serif tracking-widest text-sm uppercase transition-colors whitespace-nowrap"
                                >
                                  Open Scoreboard
                                </button>
                              )}
                              {c.status === 'awaiting_confirmation' && (
                                <button
                                  onClick={() => handleConfirmMatch(c)}
                                  className="bg-emerald-500 text-white hover:bg-emerald-400 px-4 py-2 rounded-lg text-xs font-serif tracking-widest text-sm uppercase transition-colors whitespace-nowrap"
                                >
                                  Confirm Result
                                </button>
                              )}
                            </div>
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
              <div className="bg-brand-surface p-8 rounded-2xl border border-white/5 space-y-6">
                <div className="w-12 h-12 bg-brand-red/10 rounded-xl flex items-center justify-center text-brand-red">
                  <Swords size={24} />
                </div>
                <h2 className="text-4xl font-serif text-3xl font-light tracking-wide">Challenge<br />Protocol</h2>
                <div className="space-y-4">
                  {[
                    { label: 'First Challenge', value: 'Up to 10 spots above' },
                    { label: 'Standard Play', value: 'Up to 5 spots above' },
                    { label: 'Top 10 Elite', value: 'Up or down 5 spots' },
                    { label: '#1 Champion', value: 'Must play top 5 twice/mo' },
                  ].map((rule) => (
                    <div key={rule.label} className="flex justify-between items-center py-3 border-b border-white/5">
                      <span className="text-[10px] font-serif tracking-widest text-sm uppercase text-white/40">{rule.label}</span>
                      <span className="text-xs font-bold">{rule.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'admin' && isAdmin && (
            <motion.div key="admin" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-8 max-w-4xl mx-auto">
              <div className="text-center space-y-2 mb-12">
                <h2 className="text-4xl font-serif text-3xl font-light tracking-wide">Admin Dashboard</h2>
                <p className="text-white/40 text-sm">Manage users, player ranks, and league activity.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* League Settings */}
                <div className="bg-brand-surface p-6 rounded-2xl border border-white/5 space-y-6 md:col-span-2">
                  <h3 className="text-xl font-serif tracking-widest text-sm uppercase text-brand-red">League Settings</h3>
                  <div className="bg-black/40 p-6 rounded-xl border border-white/5 flex flex-col md:flex-row items-center gap-6">
                    <div className="h-24 w-24 bg-brand-dark rounded-xl border border-white/10 flex items-center justify-center overflow-hidden shrink-0">
                      {leagueSettings?.logoUrl ? (
                        <img src={leagueSettings.logoUrl} alt="League Logo" className="w-full h-full object-contain" />
                      ) : (
                        <Trophy className="w-8 h-8 text-white/20" />
                      )}
                    </div>
                    <div className="flex-1 space-y-2 text-center md:text-left">
                      <h4 className="font-semibold">League Logo</h4>
                      <p className="text-xs text-white/40 max-w-md">Upload a custom logo for the league. This will replace the default trophy icon in the header. For best results, use a transparent PNG.</p>
                      <div className="pt-2">
                        <label className="bg-brand-red text-white px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-widest cursor-pointer hover:bg-white hover:text-brand-red transition-colors inline-block">
                          Upload Logo
                          <input type="file" accept="image/*" className="hidden" onChange={handleUploadLogo} />
                        </label>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Users Management */}
                <div className="bg-brand-surface p-6 rounded-2xl border border-white/5 space-y-6">
                  <h3 className="text-xl font-serif tracking-widest text-sm uppercase text-brand-red">Users</h3>
                  <div className="space-y-4 max-h-96 overflow-y-auto pr-2">
                    {allUsers.map(u => (
                      <div key={u.id} className="bg-black/40 p-4 rounded-xl border border-white/5 flex flex-col gap-2">
                        <div className="flex justify-between items-start">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-white/5 overflow-hidden flex items-center justify-center text-xs font-bold">
                              {u.photoURL ? <img src={u.photoURL} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" /> : (u.displayName?.[0] || '?')}
                            </div>
                            <div>
                              <p className="font-bold text-sm">{u.displayName || 'Unknown'}</p>
                              <p className="text-xs text-white/40">{u.email}</p>
                            </div>
                          </div>
                          <span className={`text-[10px] font-serif tracking-widest text-sm uppercase px-2 py-0.5 rounded-sm ${u.role === 'admin' ? 'bg-brand-red/20 text-brand-red' : 'bg-white/10 text-white/60'}`}>
                            {u.role}
                          </span>
                        </div>
                        <div className="flex gap-2 mt-2">
                          <select
                            value={u.role}
                            onChange={(e) => handleUpdateUserRole(u.id, e.target.value)}
                            className="bg-brand-surface text-xs border border-white/10 rounded px-2 py-1 text-white/60 focus:outline-none focus:border-brand-red"
                          >
                            <option value="guest">Guest</option>
                            <option value="player">Player</option>
                            <option value="admin">Admin</option>
                          </select>
                          <button onClick={() => handleDeleteUser(u.id)} className="text-xs text-brand-red hover:text-white transition-colors ml-auto">Delete</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Players Management */}
                <div className="bg-brand-surface p-6 rounded-2xl border border-white/5 space-y-6">
                  <h3 className="text-xl font-serif tracking-widest text-sm uppercase text-brand-red">Player Ranks</h3>
                  <div className="space-y-4 max-h-96 overflow-y-auto pr-2">
                    {players.map(p => (
                      <div key={p.id} className="bg-black/40 p-4 rounded-xl border border-white/5 flex items-center justify-between gap-4">
                        <div>
                          <p className="font-bold text-sm">{p.name}</p>
                          <p className="text-xs text-white/40">Current Rank: #{p.rank}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            defaultValue={p.rank}
                            onBlur={(e) => {
                              const newRank = parseInt(e.target.value);
                              if (newRank !== p.rank && !isNaN(newRank)) {
                                handleUpdatePlayerRank(p.id, newRank);
                              }
                            }}
                            className="w-16 bg-brand-surface text-xs border border-white/10 rounded px-2 py-1 text-white focus:outline-none focus:border-brand-red text-center"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Activity Moderation */}
                <div className="bg-brand-surface p-6 rounded-2xl border border-white/5 space-y-6 md:col-span-2">
                  <h3 className="text-xl font-serif tracking-widest text-sm uppercase text-brand-red">Moderate Activity</h3>
                  <div className="space-y-4 max-h-96 overflow-y-auto pr-2">
                    {activities.map(a => (
                      <div key={a.id} className="bg-black/40 p-4 rounded-xl border border-white/5 flex items-center justify-between gap-4">
                        <div>
                          <p className="text-xs text-brand-red font-serif tracking-widest text-sm uppercase mb-1">{a.type.replace('_', ' ')}</p>
                          <p className="text-sm">{a.description}</p>
                          <p className="text-[10px] text-white/40 mt-1">{formatDistanceToNow(new Date(a.timestamp))} ago</p>
                        </div>
                        <button onClick={() => handleDeleteActivity(a.id)} className="text-brand-red hover:text-white transition-colors p-2">
                          <X size={16} />
                        </button>
                      </div>
                    ))}
                  </div>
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
              className="bg-brand-surface border border-white/10 rounded-2xl p-6 w-full max-w-md relative overflow-hidden"
            >
              <button onClick={() => setClaimTarget(null)} className="absolute top-6 right-6 text-white/40 hover:text-white">
                <X size={24} />
              </button>

              <div className="mb-8">
                <span className="text-[10px] font-serif tracking-widest text-sm uppercase text-brand-red">Claim Identity</span>
                <h3 className="text-3xl font-serif text-3xl font-light tracking-wide leading-none mt-1">
                  {claimTarget.name}
                </h3>
                <p className="text-white/40 text-xs mt-2">Are you sure this is you? This action cannot be undone.</p>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setClaimTarget(null)}
                  className="flex-1 bg-white/5 border border-white/10 text-white font-serif tracking-widest text-sm uppercase p-4 rounded-xl hover:bg-white/10 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleClaimProfile(claimTarget)}
                  className="flex-[2] bg-brand-red text-white font-serif tracking-widest text-sm uppercase p-4 rounded-xl hover:bg-white hover:text-brand-red transition-colors"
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
              className="bg-brand-surface border border-white/10 rounded-2xl p-6 w-full max-w-md relative overflow-hidden"
            >
              <button onClick={() => setChallengeTarget(null)} className="absolute top-6 right-6 text-white/40 hover:text-white">
                <X size={24} />
              </button>

              <div className="mb-8">
                <span className="text-[10px] font-serif tracking-widest text-sm uppercase text-brand-red">Issue Challenge</span>
                <h3 className="text-3xl font-serif text-3xl font-light tracking-wide leading-none mt-1">
                  Vs. {challengeTarget.name}
                </h3>
                <p className="text-white/40 text-xs mt-2 font-mono">Target Rank: #{challengeTarget.rank}</p>
              </div>

              <form onSubmit={handleSendChallenge} className="space-y-6">
                <div>
                  <label className="text-[10px] font-serif tracking-widest text-sm uppercase text-white/60 flex items-center gap-2 mb-2">
                    <Target size={14} /> Select Discipline
                  </label>
                  <select name="discipline" className="w-full bg-white/5 border border-white/10 rounded-xl p-4 outline-none focus:border-brand-red text-white font-bold appearance-none cursor-pointer">
                    <option value="8-Ball">8-Ball (BCA Rules)</option>
                    <option value="9-Ball">9-Ball (Modified BCA)</option>
                    <option value="10-Ball">10-Ball (Call Shot)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-serif tracking-widest text-sm uppercase text-white/60 flex items-center gap-2 mb-2">
                    <Activity size={14} /> Race Length (Min 6)
                  </label>
                  <select name="race" className="w-full bg-white/5 border border-white/10 rounded-xl p-4 outline-none focus:border-brand-red text-white font-bold appearance-none cursor-pointer">
                    {[6, 7, 8, 9, 10, 11, 13, 15].map(n => (
                      <option key={n} value={n}>Race to {n}</option>
                    ))}
                  </select>
                </div>

                <div className="bg-brand-red/10 border border-brand-red/20 p-4 rounded-xl">
                  <p className="text-xs text-brand-red font-medium leading-relaxed">
                    By sending this challenge, the opponent has 48 hours to respond with a venue and time.
                  </p>
                </div>

                <button
                  type="submit"
                  className="w-full bg-brand-red text-white font-serif tracking-widest text-sm uppercase p-4 rounded-xl hover:bg-white hover:text-brand-red transition-colors"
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
              className="bg-brand-surface border border-white/10 rounded-2xl p-6 w-full max-w-md relative overflow-hidden"
            >
              <button onClick={() => setRespondTarget(null)} className="absolute top-6 right-6 text-white/40 hover:text-white">
                <X size={24} />
              </button>

              <div className="mb-6">
                <span className="text-[10px] font-serif tracking-widest text-sm uppercase text-brand-red">
                  {respondTarget.status === 'pending' ? 'Incoming Challenge' : 'Challenge Negotiation'}
                </span>
                <h3 className="text-3xl font-serif text-3xl font-light tracking-wide leading-none mt-1">
                  Vs. {user?.uid === respondTarget.challengerId ? respondTarget.targetName : respondTarget.challengerName}
                </h3>
              </div>

              <div className="bg-white/5 p-4 rounded-xl mb-6 border border-white/5 flex justify-between items-center">
                <div>
                  <p className="text-[10px] font-serif tracking-widest text-sm uppercase text-white/40">Discipline</p>
                  <p className="font-bold">{respondTarget.discipline}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-serif tracking-widest text-sm uppercase text-white/40">Length</p>
                  <p className="font-bold">Race to {respondTarget.race}</p>
                </div>
              </div>

              {respondTarget.negotiationHistory && respondTarget.negotiationHistory.length > 0 && (
                <div className="mb-6 space-y-3">
                  <h4 className="text-[10px] font-serif tracking-widest text-sm uppercase text-white/60">Negotiation History</h4>
                  {respondTarget.negotiationHistory.map((proposal: any) => {
                    const isMyProposal = proposal.proposedBy === user?.uid;
                    return (
                      <div key={proposal.id} className={`p-3 rounded-xl border ${isMyProposal ? 'bg-white/5 border-white/10' : 'bg-brand-red/10 border-brand-red/20'}`}>
                        <p className="text-xs font-bold mb-1">{isMyProposal ? 'You' : (proposal.proposedBy === respondTarget.challengerId ? respondTarget.challengerName : respondTarget.targetName)} proposed:</p>
                        <p className="text-sm">{format(new Date(proposal.proposedTime), 'MMM d, yyyy h:mm a')} @ {proposal.proposedVenue}</p>
                      </div>
                    );
                  })}
                </div>
              )}

              <form onSubmit={(e) => handleRespondChallenge(e, 'propose')} className="space-y-6">
                <div>
                  <label className="text-[10px] font-serif tracking-widest text-sm uppercase text-white/60 flex items-center gap-2 mb-2">
                    <MapPin size={14} /> Propose Venue
                  </label>
                  <select name="venue" className="w-full bg-white/5 border border-white/10 rounded-xl p-4 outline-none focus:border-brand-red text-white font-bold appearance-none cursor-pointer">
                    <option value="Eagles 4040">Eagles 4040</option>
                    <option value="Valley Hub">Valley Hub</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-serif tracking-widest text-sm uppercase text-white/60 flex items-center gap-2 mb-2">
                    <Calendar size={14} /> Propose Date & Time
                  </label>
                  <input
                    type="datetime-local"
                    name="time"
                    required
                    className="w-full bg-white/5 border border-white/10 rounded-xl p-4 outline-none focus:border-brand-red text-white font-bold"
                  />
                  <p className="text-[10px] text-white/40 mt-2">Must be played within 10 days of acceptance.</p>
                </div>

                <div className="flex flex-col gap-3 pt-2">
                  {respondTarget.status === 'negotiating' && (
                    <button
                      type="button"
                      onClick={(e) => handleRespondChallenge(null, 'accepted')}
                      className="w-full bg-brand-red text-white font-serif tracking-widest text-sm uppercase p-4 rounded-xl hover:bg-white hover:text-brand-red transition-colors"
                    >
                      Accept Latest Proposal
                    </button>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={(e) => setChatTargetId(respondTarget.id)}
                      className="flex-1 bg-white/5 border border-white/10 text-white tracking-widest text-xs uppercase p-4 rounded-xl hover:bg-white/10 transition-colors flex items-center justify-center gap-2"
                    >
                      <MessageCircle size={16} /> Chat
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleRespondChallenge(null, 'declined')}
                      className="flex-[0.5] bg-white/5 border border-white/10 text-white font-serif tracking-widest text-xs uppercase p-4 rounded-xl hover:bg-white/10 transition-colors"
                    >
                      Decline
                    </button>
                    <button
                      type="submit"
                      className={`flex-[2] ${respondTarget.status === 'negotiating' ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-brand-red text-white hover:bg-white hover:text-brand-red'} font-serif tracking-widest text-sm uppercase p-4 rounded-xl transition-colors`}
                    >
                      {respondTarget.status === 'negotiating' ? 'Counter Propose' : 'Propose Time & Venue'}
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Challenge Chat Component */}
      <AnimatePresence>
        {chatTargetId && (
          <ChallengeChat
            challengeId={chatTargetId}
            currentUser={user}
            onClose={() => setChatTargetId(null)}
          />
        )}
      </AnimatePresence>

      {/* Scoreboard Modal */}
      <AnimatePresence>
        {activeMatch && (
          <motion.div
            initial={{ opacity: 0, y: '100%' }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="fixed inset-0 z-[150] flex flex-col bg-black/40 text-white"
          >
            {(() => {
              const currentMatch = challenges.find(c => c.id === activeMatch.id) || activeMatch;
              return (
                <>
                  <div className="flex items-center justify-between p-6 border-b border-white/10">
                    <div>
                      <span className="text-[10px] font-serif tracking-widest text-sm uppercase text-brand-red">Live Match</span>
                      <h3 className="text-xl font-serif text-3xl font-light tracking-wide leading-none mt-1">
                        Race to {currentMatch.race}
                      </h3>
                    </div>
                    <button onClick={() => setActiveMatch(null)} className="text-white/40 hover:text-white bg-white/5 p-3 rounded-full">
                      <X size={24} />
                    </button>
                  </div>

                  <div className="flex-1 flex flex-col justify-center p-6 gap-12">
                    {/* Challenger */}
                    <div className="flex flex-col items-center gap-4">
                      <h2 className="text-3xl font-semibold uppercase tracking-tighter text-center">{currentMatch.challengerName}</h2>
                      <div className="flex items-center gap-6">
                        <button
                          onClick={() => handleUpdateScore(currentMatch.id, true, -1)}
                          className="w-16 h-16 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-3xl font-semibold hover:bg-white/10"
                        >-</button>
                        <span className="text-8xl font-semibold tracking-tighter w-32 text-center">{currentMatch.challengerScore || 0}</span>
                        <button
                          onClick={() => handleUpdateScore(currentMatch.id, true, 1)}
                          className="w-16 h-16 rounded-full bg-brand-red/20 border border-brand-red/50 text-brand-red flex items-center justify-center text-3xl font-semibold hover:bg-brand-red/30"
                        >+</button>
                      </div>
                    </div>

                    <div className="flex items-center justify-center">
                      <span className="text-white/20 font-semibold italic text-2xl">VS</span>
                    </div>

                    {/* Target */}
                    <div className="flex flex-col items-center gap-4">
                      <h2 className="text-3xl font-semibold uppercase tracking-tighter text-center">{currentMatch.targetName}</h2>
                      <div className="flex items-center gap-6">
                        <button
                          onClick={() => handleUpdateScore(currentMatch.id, false, -1)}
                          className="w-16 h-16 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-3xl font-semibold hover:bg-white/10"
                        >-</button>
                        <span className="text-8xl font-semibold tracking-tighter w-32 text-center">{currentMatch.targetScore || 0}</span>
                        <button
                          onClick={() => handleUpdateScore(currentMatch.id, false, 1)}
                          className="w-16 h-16 rounded-full bg-brand-red/20 border border-brand-red/50 text-brand-red flex items-center justify-center text-3xl font-semibold hover:bg-brand-red/30"
                        >+</button>
                      </div>
                    </div>
                  </div>

                  <div className="p-6 border-t border-white/10 bg-brand-surface">
                    {((currentMatch.challengerScore || 0) >= currentMatch.race || (currentMatch.targetScore || 0) >= currentMatch.race) ? (
                      <button
                        onClick={() => handleSubmitMatch(currentMatch)}
                        className="w-full bg-brand-red text-white font-serif tracking-widest text-sm uppercase p-6 rounded-2xl text-xl hover:bg-white hover:text-brand-red transition-colors shadow-2xl shadow-[#FF3B30]/20"
                      >
                        Submit Final Score
                      </button>
                    ) : (
                      <div className="text-center text-white/40 text-sm font-bold uppercase tracking-widest py-4">
                        First to {currentMatch.race} wins
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Bottom Navigation */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-3rem)] max-w-md">
        <div className="bg-brand-surface/90 backdrop-blur-2xl border border-white/10 p-2 rounded-2xl shadow-2xl flex items-center justify-between px-4">
          {[
            { id: 'list', icon: Trophy, label: 'List' },
            { id: 'community', icon: Activity, label: 'Feed' },
            { id: 'treasury', icon: DollarSign, label: 'Funds' },
            { id: 'profile', icon: User, label: 'Profile' },
            ...(isAdmin ? [{ id: 'admin', icon: Shield, label: 'Admin' }] : []),
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as Tab)}
                className={`relative flex flex-col items-center gap-1 p-3 rounded-xl transition-all ${isActive ? 'text-brand-red' : 'text-white/40 hover:text-white hover:bg-white/5'
                  }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="nav-pill"
                    className="absolute inset-0 bg-brand-red/10 rounded-xl"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                  />
                )}
                <Icon size={20} className="relative z-10" />
                <span className="text-[8px] font-serif tracking-widest text-sm uppercase relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <style dangerouslySetInnerHTML={{
        __html: `
        .stroke-text {
          -webkit-text-stroke: 1px rgba(255,255,255,0.2);
        }
        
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
