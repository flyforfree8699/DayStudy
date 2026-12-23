package com.study.pomodoro;

import android.content.Context;
import android.net.*;
import org.json.*;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import java.security.SecureRandom;

/** Ephemeral room, bound only to an on-link private IPv4 Wi-Fi address. */
final class StudyRoom {
    private static final int PORT = 40917;
    final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile ServerSocket server;
    private final Map<String,JSONObject> members = new HashMap<>();
    private final Map<String,Long> seen = new HashMap<>();
    private final String id = UUID.randomUUID().toString();
    private String token, name, intro, password;
    private int limit;
    private InetAddress host;
    private LinkAddress link;
    private Network wifi;

    static boolean nearby(LinkAddress local, InetAddress remote) {
        if (!(remote instanceof Inet4Address) || !remote.isSiteLocalAddress()) return false;
        byte[] a=local.getAddress().getAddress(), b=remote.getAddress();
        for (int i=0;i<local.getPrefixLength();i++)
            if (((a[i/8]^b[i/8]) & (128 >> (i%8))) != 0) return false;
        return true;
    }
    private void connectWifi(Context ctx) throws IOException {
        ConnectivityManager cm=ctx.getSystemService(ConnectivityManager.class);
        wifi=cm.getActiveNetwork();
        NetworkCapabilities caps=cm.getNetworkCapabilities(wifi);
        if (caps!=null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                && !caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
            LinkProperties props=cm.getLinkProperties(wifi);
            if (props!=null) for(LinkAddress a:props.getLinkAddresses())
                if(a.getAddress() instanceof Inet4Address && a.getAddress().isSiteLocalAddress()
                        && a.getPrefixLength()>=8) { link=a;return; }
        }
        throw new IOException("请连接同一个 Wi-Fi，关闭 VPN 后再试");
    }
    private static String shortText(JSONObject obj,String key,int length) {
        String text=obj.optString(key,"").trim();
        return text.substring(0,Math.min(text.length(),length));
    }
    private synchronized JSONObject update(JSONObject req) throws Exception {
        if(!token.equals(req.optString("code")) || !password.equals(req.optString("password")))
            return new JSONObject().put("error","邀请码或密码不正确");
        long now=android.os.SystemClock.elapsedRealtime();
        for(String member:new ArrayList<>(members.keySet()))
            if(!member.equals(id) && now-seen.get(member)>35000){members.remove(member);seen.remove(member);}
        String key=shortText(req,"id",40);
        if(req.optBoolean("leave")){
            members.remove(key);seen.remove(key);
            return new JSONObject();
        }
        if(!members.containsKey(key)&&members.size()>=limit)
            return new JSONObject().put("error","自习室已满");
        members.put(key,new JSONObject().put("nickname",shortText(req,"nickname",24))
            .put("seconds",Math.min(86400,Math.max(0,req.optInt("seconds"))))
            .put("active",req.optBoolean("active")).put("host",key.equals(id)));
        seen.put(key,now);
        return new JSONObject().put("name",name).put("intro",intro).put("limit",limit)
            .put("people",new JSONArray(members.values()));
    }
    private void listen(ServerSocket socket){
        while(!socket.isClosed()){
            try(Socket peer=socket.accept()){
                if(!nearby(link,peer.getInetAddress()))continue;
                peer.setSoTimeout(1500);
                DataInputStream input=new DataInputStream(peer.getInputStream());
                String msg=input.readUTF();
                if(msg.length()>1024||socket!=server)continue;
                JSONObject reply=update(new JSONObject(msg));
                new DataOutputStream(peer.getOutputStream()).writeUTF(reply.toString());
            }catch(Exception ignored){ /* malformed or disconnected peer */ }
        }
    }
    synchronized void close(){
        if(server!=null)try{server.close();}catch(IOException ignored){}
        server=null;host=null;members.clear();seen.clear();
    }
    JSONObject run(Context ctx,JSONObject req) throws Exception {
        String op=req.getString("op");
        if(op.equals("leave") && (server!=null||host==null)){close();return new JSONObject();}
        if(op.equals("create")||op.equals("join")){
            close();connectWifi(ctx);
            password=shortText(req,"password",32);
            if(op.equals("create")){
                host=link.getAddress();
                token=String.format(Locale.ROOT,"%08X",new SecureRandom().nextInt());
                name=shortText(req,"name",32);intro=shortText(req,"intro",80);
                limit=Math.min(50,Math.max(2,req.optInt("limit",20)));
                ServerSocket socket=new ServerSocket();
                socket.setReuseAddress(true);
                socket.bind(new InetSocketAddress(host,PORT),8);
                server=socket;
                new Thread(()->listen(socket),"DayStudy-room").start();
            }else{
                String[] parts=req.getString("invite").trim().split("#",-1);
                if(parts.length!=2||!parts[0].matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")||!parts[1].matches("[0-9A-Fa-f]{8}"))
                    throw new IOException("请输入完整的局域网邀请码");
                InetAddress target=InetAddress.getByName(parts[0]);
                if(!nearby(link,target)||target.equals(link.getAddress()))throw new IOException("房主不在当前局域网");
                host=target;token=parts[1].toUpperCase(Locale.ROOT);
            }
        }
        if(host==null)throw new IOException("请重新加入自习室");
        req.put("id",id).put("code",token).put("password",password).put("leave",op.equals("leave"));
        if(server!=null)return update(req).put("invite",host.getHostAddress()+"#"+token).put("owner",true);
        try(Socket socket=new Socket()){
            wifi.bindSocket(socket);
            socket.bind(new InetSocketAddress(link.getAddress(),0));
            socket.connect(new InetSocketAddress(host,PORT),2400);socket.setSoTimeout(2500);
            new DataOutputStream(socket.getOutputStream()).writeUTF(req.toString());
            JSONObject result=new JSONObject(new DataInputStream(socket.getInputStream()).readUTF());
            if(result.has("error"))throw new IOException(result.getString("error"));
            return result;
        }finally{if(op.equals("leave"))close();}
    }
}
