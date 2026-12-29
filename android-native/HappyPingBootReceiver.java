package com.daypulse.reminder;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class HappyPingBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        HappyPingScheduler.scheduleNext(context);
    }
}
