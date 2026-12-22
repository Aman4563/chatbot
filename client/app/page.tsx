// page.tsx
"use client";

import React from 'react';
import './globals.css';
import { Provider } from "react-redux";
import { store } from "../store";
import Sidebar from '@/Component/Sidebar';
import Chat from '@/Component/Chat';

export default function Home() {
  return (
    <Provider store={store}>
      <div className="flex h-dvh overflow-hidden">
        <Sidebar />
        <div className="flex-1 min-w-0">
          <Chat />
        </div>
      </div>
    </Provider>
  );
}
