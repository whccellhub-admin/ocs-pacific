import { useState } from 'react';
import React from 'react';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  updateProfile,
  sendPasswordResetEmail
} from 'firebase/auth';
import { auth, db } from '../lib/firebase';
import { setDoc, doc } from 'firebase/firestore';
import { Loader2, Mail, Lock, User } from 'lucide-react';
import { cn } from '../lib/utils';

export default function AuthView() {
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (isLogin) {
        await signInWithEmailAndPassword(auth, email, password);
      } else {
        if (!displayName.trim()) {
          setError('Please enter your full name');
          setLoading(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName });
        
        await setDoc(doc(db, 'users', cred.user.uid), {
          name: displayName,
          email: email,
          createdAt: new Date().toISOString()
        });
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email) {
      setError('Please enter your email address first');
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email);
      alert('Password reset email sent. Please check your inbox.');
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white rounded-2xl shadow-xl p-8 border border-sand">
      <div className="text-center mb-8">
        <h2 className="text-2xl font-bold text-coconut">{isLogin ? 'Researcher Login' : 'Create Researcher Account'}</h2>
        <p className="text-coconut/60 text-sm mt-2">
          {isLogin ? 'Welcome back to the Pacific Card sorting tool.' : 'Join researchers across the Pacific region.'}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {!isLogin && (
          <div className="space-y-1">
            <label className="text-sm font-semibold text-coconut block">Full Name</label>
            <div className="relative">
              <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-coconut/40" />
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g., John Doe"
                className="w-full pl-10 pr-4 py-2 border border-sand rounded-xl bg-sand/10 focus:ring-2 focus:ring-ocean outline-none transition-all"
                required
              />
            </div>
          </div>
        )}

        <div className="space-y-1">
          <label className="text-sm font-semibold text-coconut block">Email</label>
          <div className="relative">
            <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-coconut/40" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full pl-10 pr-4 py-2 border border-sand rounded-xl bg-sand/10 focus:ring-2 focus:ring-ocean outline-none transition-all"
              required
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-sm font-semibold text-coconut block">Password</label>
          <div className="relative">
            <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-coconut/40" />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full pl-10 pr-4 py-2 border border-sand rounded-xl bg-sand/10 focus:ring-2 focus:ring-ocean outline-none transition-all"
              required
            />
          </div>
        </div>

        {error && (
          <p className="text-coral text-xs font-medium text-center bg-coral/10 p-2 rounded-lg">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-ocean hover:bg-ocean/90 text-white font-bold py-3 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 hover:translate-y-[-1px] active:translate-y-[1px] disabled:opacity-70"
        >
          {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : (isLogin ? 'Login' : 'Sign Up')}
        </button>

        <div className="flex flex-col gap-2 mt-6">
          <button
            type="button"
            onClick={() => setIsLogin(!isLogin)}
            className="text-ocean text-sm font-semibold hover:underline"
          >
            {isLogin ? "Don't have an account? Sign up" : 'Already have an account? Login'}
          </button>
          
          {isLogin && (
            <button
              type="button"
              onClick={handleForgotPassword}
              className="text-coconut/60 text-xs hover:text-ocean transition-colors"
            >
              Forgot Password?
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
