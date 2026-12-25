/* 테넷 홈페이지 동작: 상단 바, 인앱 브라우저 안내, 영상 크게 보기, 문자·이메일 문의 */
(function(){
  'use strict';
  var TEL='01030813730';
  var TEL_TEXT='010-3081-3730';
  var root=document.documentElement;

  var MAIL='tenetent@tenet.or.kr';
  /* 문의 종류마다 제목, 고를 항목, 내용 예시가 바뀐다 */
  var TOPICS={
    data:{name:'학습 데이터 녹음',needs:['음성','가창','악기','보컬 섭외','연주자 섭외','파일 정리','월 단위 녹음실 상주'],hint:'예) 성우 10명, 1인당 500문장, 48kHz 24bit, 납품 희망일'},
    song:{name:'AI 곡 카피 제작',needs:['가사','멜로디','편곡','보컬 재녹음','등록 준비','발매'],hint:'예) 곡 링크, 만든 AI 서비스 이름, 직접 쓴 부분'},
    etc:{name:'그 밖의',needs:[],hint:'예) 30초 광고 음원 1곡, 다음 달 둘째 주까지'}
  };

  function $(sel,ctx){return (ctx||document).querySelector(sel)}
  function $all(sel,ctx){return Array.prototype.slice.call((ctx||document).querySelectorAll(sel))}
  function el(tag,attrs,text){
    var n=document.createElement(tag);
    Object.keys(attrs||{}).forEach(function(k){n.setAttribute(k,attrs[k])});
    if(text!==undefined)n.textContent=text;
    return n;
  }
  /* 인앱 웹뷰는 clipboard API가 있어도 거절하는 일이 많아 예전 방식으로 한 번 더 시도한다 */
  function copyLegacy(text){
    return new Promise(function(res,rej){
      var t=el('textarea',{readonly:''});t.value=text;t.style.cssText='position:fixed;opacity:0;font-size:16px';
      document.body.appendChild(t);t.select();t.setSelectionRange(0,text.length);
      var ok=false;try{ok=document.execCommand('copy')}catch(e){ok=false}
      t.remove();
      if(ok)res();else rej(new Error('copy failed'));
    });
  }
  function copyText(text){
    if(!(navigator.clipboard&&navigator.clipboard.writeText))return copyLegacy(text);
    return navigator.clipboard.writeText(text).catch(function(){return copyLegacy(text)});
  }
  /* 화면에 들어와 있는지 지켜본다. IntersectionObserver가 없으면 false를 돌려준다 */
  function watch(nodes,margin,onChange){
    if(!('IntersectionObserver' in window)||!nodes.length)return false;
    var seen=[];
    var io=new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        seen=seen.filter(function(n){return n!==en.target});
        if(en.isIntersecting)seen=seen.concat(en.target);
      });
      onChange(seen.length>0);
    },{rootMargin:margin});
    nodes.forEach(function(n){io.observe(n)});
    return true;
  }

  /* 상단 바: 첫 화면 사진 위에서는 투명, 지나가면 남색 */
  function mountTopBar(){
    var bar=$('#topbar'),hero=$('#hero'),btn=$('#mbtn'),nav=$('#mnav');
    if(!bar)return;
    /* 관찰 결과가 오기 전에 남색으로 깜빡이지 않게 첫 화면 위에 있다고 보고 시작한다 */
    var overHero=!!hero&&'IntersectionObserver' in window,open=false;
    function paint(){bar.classList.toggle('solid',!overHero||open)}
    function setOpen(next){
      open=next;
      if(nav)nav.hidden=!open;
      if(btn){btn.setAttribute('aria-expanded',String(open));btn.textContent=open?'닫기':'메뉴'}
      paint();
    }
    if(hero){
      /* 첫 화면 글자가 로고 밑으로 들어오기 전에 바를 남색으로 채운다 */
      var mark=el('i',{'aria-hidden':'true'});
      mark.style.cssText='position:absolute;left:0;top:0;width:1px;height:48px;pointer-events:none';
      hero.appendChild(mark);
      watch([mark],'0px',function(on){overHero=on;paint()});
    }
    paint();
    if(!btn||!nav)return;
    btn.addEventListener('click',function(){setOpen(!open)});
    nav.addEventListener('click',function(e){if(e.target.closest('a'))setOpen(false)});
    /* 키보드 초점이 메뉴 밖으로 나가면 닫는다. 열린 메뉴가 뒤 요소를 가리지 않게 */
    bar.addEventListener('focusout',function(e){if(open&&e.relatedTarget&&!bar.contains(e.relatedTarget))setOpen(false)});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&open){setOpen(false);btn.focus()}});
    if(window.matchMedia){
      var wide=window.matchMedia('(min-width:561px)');
      var onWide=function(m){if(m.matches&&open)setOpen(false)};
      if(wide.addEventListener)wide.addEventListener('change',onWide);else if(wide.addListener)wide.addListener(onWide);
    }
  }

  /* 모바일 하단 바: 첫 화면과 문의란이 보이는 동안은 숨긴다 */
  function mountMobileBar(){
    var bar=$('#mbar');
    if(!bar)return;
    var targets=[$('#hero'),$('#contact')].filter(Boolean);
    var ok=watch(targets,'0px',function(on){bar.classList.toggle('off',on)});
    if(!ok)bar.classList.remove('off');
  }

  /* 인앱 브라우저(카카오톡·인스타·페이스북·네이버·라인) → 기본 브라우저 안내 */
  function inAppName(ua){
    if(/KAKAOTALK/i.test(ua))return '카카오톡';
    if(/Barcelona|Threads/i.test(ua))return '스레드';
    if(/Instagram/i.test(ua))return '인스타그램';
    if(/FBAN|FBAV/i.test(ua))return '페이스북';
    if(/NAVER\(inapp/i.test(ua))return '네이버 앱';
    if(/\bLine\//i.test(ua))return '라인';
    return '';
  }
  function mountInApp(){
    var ua=navigator.userAgent;
    /* ?inapp=android|ios 로 안내 화면을 미리 볼 수 있다 */
    var forced=(location.search.match(/[?&]inapp=(android|ios)\b/)||[])[1]||'';
    var name=inAppName(ua)||(forced?'카카오톡':'');
    if(!name)return;
    var android=forced?forced==='android':/Android/i.test(ua);
    /* 카카오톡은 자체 스킴으로 두 OS 모두 기본 브라우저를 바로 연다 */
    var kakao=!forced&&/KAKAOTALK/i.test(ua);
    var bar=el('div',{'class':'inapp',role:'region','aria-label':'브라우저 안내'});
    var msg=el('p',{},name+' 안에서는 문자나 이메일 보내기가 막힐 수 있습니다. '
      +(kakao?'기본 브라우저에서 열어 주세요.':android?'Chrome에서 열어 주세요.':'주소를 복사해 Safari에서 열어 주세요.'));
    var go=el('button',{'class':'go',type:'button'},kakao?'기본 브라우저로 열기':android?'Chrome으로 열기':'주소 복사');
    var x=el('button',{'class':'x',type:'button'},'그냥 보기');
    /* 미리보기용 inapp 값은 넘기지 않고, 광고 유입 값(utm 등)은 그대로 넘긴다 */
    var query=location.search.replace(/([?&])inapp=[^&]*&?/,'$1').replace(/[?&]$/,'');
    var here=location.origin+location.pathname+query+location.hash;
    function fit(){root.style.setProperty('--inapp-h',(bar.isConnected?bar.offsetHeight:0)+'px')}
    function copyHere(){
      copyText(here)
        .then(function(){msg.textContent='주소를 복사했습니다. Safari를 열고 주소창에 붙여 넣어 주세요.'})
        .catch(function(){msg.textContent='복사가 막혀 있습니다. 화면의 ··· 메뉴에서 "Safari로 열기"를 눌러 주세요.'})
        .then(fit);
    }
    go.addEventListener('click',function(){
      if(kakao){
        location.href='kakaotalk://web/openExternal?url='+encodeURIComponent(here);
        setTimeout(function(){
          if(document.visibilityState!=='visible')return;
          if(android){msg.textContent='브라우저가 열리지 않으면 화면의 ⋮ 메뉴에서 "다른 브라우저로 열기"를 눌러 주세요.';fit()}
          else copyHere();
        },1500);
        return;
      }
      if(android){
        /* intent 주소는 #위치를 담지 못한다. 문의란에서 왔으면 fallback 주소만 그 위치를 지킨다 */
        location.href='intent://'+location.host+location.pathname+query+'#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url='+encodeURIComponent(here)+';end';
        setTimeout(function(){msg.textContent='Chrome이 열리지 않으면 화면의 ⋮ 메뉴에서 "다른 브라우저로 열기"를 눌러 주세요.';fit()},1500);
        return;
      }
      copyHere();
    });
    x.addEventListener('click',function(){bar.remove();fit();window.removeEventListener('resize',fit)});
    bar.appendChild(msg);bar.appendChild(go);bar.appendChild(x);
    document.body.insertBefore(bar,document.body.firstChild);
    fit();
    window.addEventListener('resize',fit);
    /* 웹폰트가 늦게 들어오면 안내 문구 줄 수가 바뀐다 */
    window.addEventListener('load',fit);
    if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fit);
  }

  /* 라이트박스: data-yt는 유튜브 영상 */
  function mountLightbox(){
    var triggers=$all('[data-yt]');
    if(!triggers.length)return;
    var lb=el('div',{'class':'lb',hidden:'',role:'dialog','aria-modal':'true','aria-label':'크게 보기'});
    var closeBtn=el('button',{type:'button','aria-label':'닫기'},'✕');
    var box=el('div',{});
    lb.appendChild(closeBtn);lb.appendChild(box);
    var last=null;
    function setInert(on){
      $all('body > *').forEach(function(n){if(n!==lb)n.inert=on});
      document.body.classList.toggle('lock',on);
    }
    /* 휴대폰 뒤로 가기가 사이트를 떠나지 않고 이 창만 닫도록 기록을 한 칸 남긴다 */
    function close(viaPop){
      if(lb.hidden)return;
      lb.hidden=true;box.textContent='';setInert(false);
      if(last)last.focus();
      if(viaPop!==true&&history.state&&history.state.lb)history.back();
    }
    function open(from){
      var yt=from.getAttribute('data-yt'),title=from.getAttribute('data-t')||'';
      try{history.pushState({lb:1},'')}catch(e){/* 기록을 못 남겨도 창은 연다 */}
      var fr=el('div',{'class':'fr yt'});
      fr.appendChild(el('iframe',{
        src:'https://www.youtube-nocookie.com/embed/'+encodeURIComponent(yt)+'?autoplay=1&rel=0',
        allow:'autoplay; encrypted-media; picture-in-picture',allowfullscreen:'',title:title||'유튜브 영상'
      }));
      box.textContent='';box.appendChild(fr);
      if(title)box.appendChild(el('p',{'class':'cap'},title));
      lb.setAttribute('aria-label',title||'크게 보기');
      last=from;lb.hidden=false;setInert(true);closeBtn.focus();
    }
    lb.addEventListener('click',function(e){
      var t=e.target;
      if(t===lb||t===box||t===closeBtn)close();
    });
    document.addEventListener('keydown',function(e){if(e.key==='Escape')close()});
    window.addEventListener('popstate',function(){close(true)});
    triggers.forEach(function(t){
      t.addEventListener('click',function(e){
        /* 새 탭으로 열려는 클릭은 그대로 둔다 */
        if(e.metaKey||e.ctrlKey||e.shiftKey)return;
        e.preventDefault();open(t);
      });
    });
    document.body.appendChild(lb);
  }

  /* 곡의 네 부분이 화면에 들어오면 한 번 채워진다 */
  function mountLane(){
    var lane=$('#lane');
    if(!lane)return;
    lane.classList.add('wait');
    var ok=watch([lane],'0px 0px -20% 0px',function(on){if(on)lane.classList.remove('wait')});
    if(!ok)lane.classList.remove('wait');
  }

  /* 문의 종류를 바꾸면 고를 항목과 예시 문구를 갈아 끼운다 */
  function mountTopics(form){
    var needs=$('#needs'),chips=$('#chips'),msg=form.elements.msg;
    var filled='';
    function paint(){
      /* 링크가 채워 준 문구를 그대로 둔 채 종류를 바꾸면 지운다 */
      if(filled&&msg.value===filled)msg.value='';
      filled='';
      var t=TOPICS[form.elements.topic.value]||TOPICS.etc;
      msg.placeholder=t.hint;
      chips.textContent='';
      needs.hidden=!t.needs.length;
      t.needs.forEach(function(n){
        var label=el('label',{});
        label.appendChild(el('input',{type:'checkbox',name:'need',value:n}));
        label.appendChild(el('span',{},n));
        chips.appendChild(label);
      });
    }
    $all('input[name="topic"]',form).forEach(function(r){r.addEventListener('change',paint)});
    $all('[data-topic]').forEach(function(a){
      a.addEventListener('click',function(){
        form.elements.topic.value=a.getAttribute('data-topic');
        paint();
        var preset=a.getAttribute('data-msg');
        if(preset&&!msg.value.trim()){msg.value=preset;filled=preset}
      });
    });
    paint();
  }

  /* 서버가 없으므로 적은 내용을 문자 앱이나 메일 앱에 담아 연다 */
  function readForm(form){
    function v(n){return String(form.elements[n].value||'').trim()}
    var missing=['org','who'].filter(function(n){return !v(n)});
    if(missing.length)return {missing:missing};
    var t=TOPICS[v('topic')]||TOPICS.etc;
    var needs=$all('input[name="need"]:checked',form).map(function(n){return n.value});
    var lines=['[테넷 '+t.name+' 문의]','보내는 분: '+v('org'),'연락처: '+v('who')];
    if(needs.length)lines.push('필요한 것: '+needs.join(', '));
    if(v('msg'))lines.push('내용: '+v('msg'));
    return {text:lines.join('\n'),subject:'['+t.name+' 문의] '+v('org')};
  }
  function mountForm(){
    var form=$('form[data-inq]');
    if(!form)return;
    mountTopics(form);
    var out=$('[data-ok]',form);
    function say(t,ok){out.textContent=t;out.classList.toggle('good',!!ok)}
    /* 보낼 수 있으면 문안을, 아니면 null을 돌려주고 빠진 칸을 표시한다 */
    function ready(){
      var r=readForm(form);
      ['org','who'].forEach(function(n){form.elements[n].removeAttribute('aria-invalid')});
      if(!r.missing)return r;
      r.missing.forEach(function(n){form.elements[n].setAttribute('aria-invalid','true')});
      form.elements[r.missing[0]].focus();
      say('회사 또는 이름과 답장 받을 연락처를 적어 주세요.');
      return null;
    }
    /* PC에는 문자 앱이나 메일 앱이 없는 경우가 많다. 앱을 여는 동시에 내용을 복사해 둔다 */
    function send(text,url,app,to){
      copyText(text)
        .then(function(){say(app+' 창에서 전송을 누르면 접수됩니다. 창이 열리지 않으면 '+to+'로 붙여 넣어 보내 주세요. 내용은 이미 복사해 두었습니다.',true)})
        .catch(function(){say(app+' 창에서 전송을 누르면 접수됩니다. 창이 열리지 않으면 '+to+'로 직접 보내 주세요.',true)});
      var web=$('#web');
      if(web)web.hidden=app!=='메일'||(window.matchMedia&&window.matchMedia('(pointer: coarse)').matches);
      location.href=url;
    }
    form.addEventListener('submit',function(e){e.preventDefault()});
    /* 입력칸에서 Enter(모바일 키보드의 '다음')는 다음 칸으로. 한글 조합 중인 Enter는 건드리지 않는다 */
    var nextOf={org:'who',who:'msg'};
    form.addEventListener('keydown',function(e){
      var t=e.target;
      if(e.key!=='Enter'||t.tagName!=='INPUT'||e.isComposing||e.keyCode===229)return;
      var next=form.elements[nextOf[t.name]];
      if(next){e.preventDefault();next.focus()}
    });
    form.addEventListener('input',function(e){
      if(e.target.getAttribute('aria-invalid'))e.target.removeAttribute('aria-invalid');
    });
    $('[data-sms]',form).addEventListener('click',function(){
      var r=ready();if(!r)return;
      send(r.text,'sms:'+TEL+'?&body='+encodeURIComponent(r.text),'문자',TEL_TEXT);
    });
    $('[data-mail]',form).addEventListener('click',function(){
      var r=ready();if(!r)return;
      send(r.text,'mailto:'+MAIL+'?subject='+encodeURIComponent(r.subject)+'&body='+encodeURIComponent(r.text.replace(/\n/g,'\r\n')),'메일',MAIL);
    });
    $('[data-copy]',form).addEventListener('click',function(){
      var r=ready();if(!r)return;
      copyText(r.text)
        .then(function(){say('복사했습니다. 문자 '+TEL_TEXT+', 이메일 '+MAIL+', 인스타그램 DM @tenet_ent 중 편한 곳에 붙여 넣어 주세요.',true)})
        .catch(function(){say('복사가 막혀 있습니다. '+TEL_TEXT+'으로 전화 주세요.')});
    });
  }

  /* 인쇄할 때 접힌 답변도 나오게 잠시 펼친다 */
  function mountPrint(){
    window.addEventListener('beforeprint',function(){
      $all('details:not([open])').forEach(function(d){d.open=true;d.setAttribute('data-p','')});
    });
    window.addEventListener('afterprint',function(){
      $all('details[data-p]').forEach(function(d){d.open=false;d.removeAttribute('data-p')});
    });
  }

  function init(){
    mountInApp();mountTopBar();mountMobileBar();mountLane();
    mountLightbox();mountForm();mountPrint();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
