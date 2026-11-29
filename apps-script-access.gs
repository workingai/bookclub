// Rename the original doGet to doGetWithoutMemberAccess before adding this module.
function doGet(e) {
  var action=String((e.parameter||{}).action||'');
  var response=doGetWithoutMemberAccess(e);
  if(action!=='getTopics'&&action!=='getComments')return response;
  if(validMemberRead_(e.parameter||{}))return response;
  var rows=JSON.parse(response.getContent());
  if(!Array.isArray(rows))return response;
  if(action==='getComments')return jsonOutput(rows.map(function(){return {};}));
  var fields=['Topic ID','ID','id','Writer','writer','Date','date','Book','book','Subject','CommentCount'];
  return jsonOutput(rows.map(function(row){var clean={};fields.forEach(function(key){if(Object.prototype.hasOwnProperty.call(row,key))clean[key]=row[key];});return clean;}));
}
function validMemberRead_(p){
  if(!p.accessUser||!p.accessTime||!p.accessProof||Math.abs(Date.now()-Number(p.accessTime))>60000)return false;
  var secret=PropertiesService.getScriptProperties().getProperty('BOOKCLUB_PUSH_SECRET');
  if(!secret)return false;
  var proof=Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature('readers-read-v1:'+p.accessTime+':'+p.accessUser,secret,Utilities.Charset.UTF_8)).replace(/=+$/,'');
  return proof===p.accessProof&&checkMemberExists(p.accessUser);
}
