package com.piyushpatel.attendance;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Reschedules all saved attendance alarms after device reboot or app update. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            AlarmScheduler.rescheduleAll(context);
        }
    }
}
